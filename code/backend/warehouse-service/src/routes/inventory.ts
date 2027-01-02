import { Router } from 'express';
import { z } from 'zod';
import { ValidationError } from '../lib/errors.js';
import { parsePagination } from '../lib/pagination.js';
import { getInventoryBySku, listInventory } from '../services/inventoryService.js';
import { runPhysicalStoreTick } from '../services/physicalStoreService.js';
import { listStockMovements } from '../services/stockMovementService.js';

const SimulatePhysicalStoreBody = z
  .object({
    sales: z.record(z.string().min(1), z.int().min(0)).optional(),
  })
  .optional();

export const inventoryRouter = Router();

inventoryRouter.get('/', async (req, res, next) => {
  try {
    const pagination = parsePagination(req.query as Record<string, unknown>);
    const result = await listInventory(pagination);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

inventoryRouter.post('/physical-store/simulate', async (req, res, next) => {
  try {
    const parsed = SimulatePhysicalStoreBody.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError(
        parsed.error.issues[0]?.message ?? 'sales must map SKUs to non-negative integers.',
      );
    }
    const result = await runPhysicalStoreTick(undefined, parsed.data?.sales);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

inventoryRouter.get('/:sku/movements', async (req, res, next) => {
  try {
    const pagination = parsePagination(req.query as Record<string, unknown>);
    const result = await listStockMovements(req.params.sku, pagination);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

inventoryRouter.get('/:sku', async (req, res, next) => {
  try {
    const item = await getInventoryBySku(req.params.sku);
    res.json(item);
  } catch (err) {
    next(err);
  }
});
