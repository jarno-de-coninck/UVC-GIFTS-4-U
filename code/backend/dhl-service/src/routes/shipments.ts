/**
 * The shipment endpoints of the DHL API (products/api-specification.md).
 *
 * @module routes/shipments
 */
import { Router } from 'express';
import { z } from 'zod';
import { type PrismaClient, ShipmentStatus, TransportLeg } from '../generated/prisma/client.js';
import { subscribe } from '../lib/live.js';
import { advanceShipment } from '../shipments/advanceShipment.js';
import { toShipmentResource, WITH_HISTORY } from '../shipments/shipmentResource.js';
import { loadVanTypes } from '../shipments/vanEstimate.js';

/**
 * The query of `GET /shipments`: optional `leg` and `status` filters, and
 * `page` and `page_size` like hk-export-service (25 per page by default).
 */
const ListQuery = z.object({
  leg: z.enum(TransportLeg).optional(),
  status: z.enum(ShipmentStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).default(25),
});

const notFound = (trackingNumber: string) => ({
  error: { code: 'NOT_FOUND', message: `Shipment ${trackingNumber} does not exist` },
});

/**
 * Creates the router for `/shipments`.
 *
 * The database is injected so tests can use their own test database.
 * Express 4 does not catch errors of async handlers, so each handler passes
 * them to `next()`; otherwise a database error would crash the service.
 *
 * @param db - Prisma client of the DHL database.
 */
export function createShipmentsRouter(db: PrismaClient): Router {
  const router = Router();

  /**
   * `GET /shipments` - all shipments, newest first, in pages:
   * `{ data, page, page_size, total }`. `leg` and `status` filter the list
   * (US-DHL-05 AC1, backend part). An invalid filter or paging value gives `400`.
   */
  router.get('/shipments', async (req, res, next) => {
    const query = ListQuery.safeParse(req.query);
    if (!query.success) {
      res.status(400).json({ error: { code: 'VALIDATION_FAILED', message: z.prettifyError(query.error) } });
      return;
    }

    const { leg, status, page, page_size: pageSize } = query.data;
    const where = { leg, status };
    try {
      const [shipments, total, vanTypes] = await Promise.all([
        db.shipment.findMany({
          where,
          include: WITH_HISTORY,
          // The tracking number keeps the order fixed between pages when two shipments have the same time
          orderBy: [{ createdAt: 'desc' }, { trackingNumber: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.shipment.count({ where }),
        loadVanTypes(db),
      ]);

      res.json({
        data: shipments.map((shipment) => toShipmentResource(shipment, vanTypes)),
        page,
        page_size: pageSize,
        total,
      });
    } catch (error) {
      next(error);
    }
  });

  /** `GET /shipments/stream` - Server-Sent Events: one message every time a shipment changed (US-DHL-05 AC2). */
  router.get('/shipments/stream', (_req, res) => subscribe(res));

  /**
   * `GET /shipments/:trackingNumber` - one shipment with its van estimate and history, or `404`.
   * Must stay below `/stream`, or "stream" is read as a tracking number.
   */
  router.get('/shipments/:trackingNumber', async (req, res, next) => {
    const { trackingNumber } = req.params;

    try {
      const shipment = await db.shipment.findUnique({ where: { trackingNumber }, include: WITH_HISTORY });
      if (!shipment) {
        res.status(404).json(notFound(trackingNumber));
        return;
      }

      res.json(toShipmentResource(shipment, await loadVanTypes(db)));
    } catch (error) {
      next(error);
    }
  });

  /**
   * `POST /shipments/:trackingNumber/advance` - moves the shipment to its next
   * status, publishes the status event and returns the shipment (US-DHL-04).
   * `404` for an unknown shipment, `409` for a delivered or failed one: then
   * nothing is saved or published (US-DHL-04 AC4).
   */
  router.post('/shipments/:trackingNumber/advance', async (req, res, next) => {
    const { trackingNumber } = req.params;

    try {
      // Loaded first: if this fails, the shipment is not advanced while the client gets an error
      const vanTypes = await loadVanTypes(db);
      const result = await advanceShipment(db, trackingNumber);

      if (result.outcome === 'NOT_FOUND') {
        res.status(404).json(notFound(trackingNumber));
        return;
      }
      if (result.outcome === 'REFUSED') {
        res.status(409).json({ error: { code: 'CONFLICT', message: result.message } });
        return;
      }

      res.json(toShipmentResource(result.shipment, vanTypes));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
