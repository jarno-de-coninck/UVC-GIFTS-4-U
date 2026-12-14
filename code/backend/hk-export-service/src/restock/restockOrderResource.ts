/**
 * The SupplierRestockOrder resource of the HK API (products/api-specification.md).
 *
 * @module restock/restockOrderResource
 */
import type { DispatchException, SupplierRestockOrder } from '../generated/prisma/client.js';

/** A restock order as the database returns it, with its dispatch exceptions. */
export type RestockOrderWithExceptions = SupplierRestockOrder & { dispatchExceptions: DispatchException[] };

/**
 * Turns a database row into the SupplierRestockOrder the API returns: the
 * `SUPPLIER_RESTOCK_ORDER` columns in `snake_case`, plus `exceptions` with
 * its `DISPATCH_EXCEPTION` rows. Dates are ISO 8601 strings in UTC.
 *
 * @param order - The restock order with its `dispatchExceptions`.
 */
export function toRestockOrderResource(order: RestockOrderWithExceptions) {
  return {
    restock_order_id: order.restockOrderId,
    sku: order.sku,
    quantity_ordered: order.quantityOrdered,
    quantity_dispatched: order.quantityDispatched,
    status: order.status,
    expected_delivery_date: order.expectedDeliveryDate.toISOString(),
    created_at: order.createdAt.toISOString(),
    dispatched_at: order.dispatchedAt?.toISOString() ?? null,
    exceptions: order.dispatchExceptions.map((exception) => ({
      exception_id: exception.exceptionId,
      restock_order_id: exception.restockOrderId,
      exception_type: exception.exceptionType,
      problem_dimension: exception.problemDimension,
      reason: exception.reason,
      revised_delivery_date: exception.revisedDeliveryDate.toISOString(),
      created_at: exception.createdAt.toISOString(),
    })),
  };
}
