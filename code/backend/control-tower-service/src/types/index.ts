/**
 * Shapes of the REST API (products/api-specification.md, Control Tower). Field names are snake_case, as in the spec.
 *
 * @module types
 */
import type { ActionStatus, ActionType, ExceptionType, FollowUpStatus, OrderStatus, RestockStatus, ReturnReason, ReturnResolution, ReturnStep } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';

/** The OrderException resource: a problem a partner reported on an order. More fields are added per acceptance criterion. */
export interface OrderException {
  exception_id: string;
  /** ExceptionType from products/api-message-design.md, for example `LOST_PACKAGE` */
  exception_type: ExceptionType;
  /** ISO 8601 timestamp of the new expected delivery date of a delay; null for other exceptions */
  revised_delivery_date: string | null;
  /** The SKU that is short, for example `TSH-WHT-M-001`, for an OUT_OF_STOCK issue (US-CT-19 AC2); null for other exceptions */
  sku: string | null;
  /**
   * ISO 8601 timestamp of the earliest expected delivery of an open restock order for that SKU (US-CT-19 AC3);
   * null for other exceptions and when no restock order with an expected date is open for it
   */
  expected_restock_date: string | null;
  /** ISO 8601 timestamp of when the partner reported it: occurred_at of its event (US-CT-09 AC3) */
  created_at: string;
  /** The partner that reported it and has to solve it, for example `DHL` (US-CT-10); null when the sender is not a supply chain partner */
  responsible_partner: string | null;
}

/** An OrderException in `GET /exceptions`: with its order and how far its follow-up is (US-CT-31). */
export interface ListedException extends OrderException {
  /** The order it is about */
  order_id: string;
  order_number: string;
  /** The reason text from the partner */
  reason: string;
  /** OPEN for a new issue (US-CT-31 AC2) */
  follow_up_status: FollowUpStatus;
  /** Who solves it: a person or a partner, as the employee typed it (US-CT-31 AC1); null when nobody is assigned */
  assigned_to: string | null;
}

/** The filters of `GET /exceptions`; a filter that is left out filters nothing. */
export interface ExceptionFilters {
  /** Only the issues with one of these follow-up statuses */
  followUpStatuses?: FollowUpStatus[];
  /** True: only the issues of the open orders of the overview, so not those of a delivered order that needs nothing anymore */
  openOrdersOnly?: boolean;
}

/** One item of a TrackedOrder, from TRACKED_ORDER_ITEM. */
export interface OrderItem {
  /** Same id as the order item in the webshop */
  order_item_id: string;
  sku: string;
  /** How many the customer ordered: the most a reprint can be for */
  quantity: number;
}

/** The TrackedOrder resource. More fields are added per acceptance criterion. */
export interface TrackedOrder {
  order_id: string;
  order_number: string;
  /** CustomerType from products/api-message-design.md */
  customer_type: 'B2B' | 'B2C';
  /** True for a priority order: every B2B order, until the employee changes it (US-CT-14, US-CT-16) */
  is_priority: boolean;
  /** The SKU of every product in the order */
  skus: string[];
  /** Every item of the order, so an action such as a reprint can name the item */
  items: OrderItem[];
  /** The latest happy flow step of the order; grows with the OrderStatus enum in the Prisma schema */
  current_status: OrderStatus;
  /** ISO 8601 timestamp, for example `2026-12-02T17:00:00.000Z` */
  promised_delivery_date: string;
  /** ISO 8601 timestamp of the latest event about the order */
  last_updated_at: string;
  /** The Partner that has to act next, for example `WAREHOUSE`; null for an order without one */
  responsible_partner: string | null;
  /** The exceptions that are not resolved, oldest first; empty for an order without problems */
  open_exceptions: OrderException[];
  /** The newest return of the order (US-CT-12); null for an order without a return */
  latest_return: OrderReturn | null;
  /** The employee's own note on the order (US-CT-21 AC8); null until one is saved */
  notes: string | null;
  /** True while the order is flagged by the employee (US-CT-25) */
  is_flagged: boolean;
}

/** The newest return of an order, as part of a TrackedOrder. More fields are added per acceptance criterion. */
export interface OrderReturn {
  return_id: string;
  /** How far the return is: REQUESTED, ASSESSED or RECEIVED */
  step: ReturnStep;
  /** ReturnReason from products/api-message-design.md, for example `WRONG_PRINT` (US-CT-12 AC2) */
  reason: ReturnReason;
  /** The agreed outcome, ReturnResolution from products/api-message-design.md, for example `REPRINT`; null until it is agreed (US-CT-12 AC3) */
  outcome: ReturnResolution | null;
}

/** The filters of `GET /orders`; a filter that is left out filters nothing. */
export interface OrderFilters {
  /** Only orders with this current status */
  status?: OrderStatus;
  /** Only orders with an item of this SKU */
  sku?: string;
}

/** The Notification resource: tells the employee about an issue on an order (US-CT-27), or that it takes too long (US-CT-29). */
export interface Notification {
  notification_id: string;
  /** The order it is about */
  order_id: string;
  order_number: string;
  /** ExceptionType of the issue, for example `CUSTOMS_DELAY`; null for a lead time alert, which is not about an issue */
  exception_type: ExceptionType | null;
  /** The reason text from the partner, or the current and the promised lead time */
  message: string;
  /**
   * The partner that has to solve it, for example `DHL`; null when the sender is not a supply chain partner.
   * For a lead time alert the partner that has to act next on the order
   */
  responsible_partner: string | null;
  is_read: boolean;
  /** ISO 8601 timestamp of when the Control Tower made the notification */
  sent_at: string;
}

/** The filters of `GET /notifications`; a filter that is left out filters nothing. */
export interface NotificationFilters {
  /** Only the read (true) or the unread (false) notifications */
  isRead?: boolean;
}

/** The StockItem resource: the last known stock of one SKU. More fields are added per acceptance criterion. */
export interface StockItem {
  sku: string;
  product_name: string;
  /** quantity_available from the latest stock.level_changed: what is left to sell */
  current_stock: number;
  /** reorder_point from the latest stock.level_changed: below it, the Warehouse orders new stock */
  reorder_point: number;
  /** True when current_stock is below reorder_point (products/api-specification.md, StockItem) */
  is_stock_risk: boolean;
}

/** The RestockOverview resource: a restock order of the Warehouse at Hong Kong Novelty Goods (RESTOCK_OVERVIEW). */
export interface RestockOverview {
  restock_order_id: string;
  sku: string;
  quantity_ordered: number;
  /** ORDERED, CONFIRMED, IN_TRANSIT or DELIVERED */
  status: RestockStatus;
  /** ISO 8601 timestamp; the revised date after a delay, null until Hong Kong Novelty Goods confirms */
  expected_delivery_date: string | null;
  /** Why the expected delivery date moved; null while the restock order has no delay */
  delay_reason: string | null;
  /** ISO 8601 timestamp of the latest event about the restock order */
  last_updated_at: string;
}

/** The OrderEvent resource: one event in the timeline of an order. More fields are added per acceptance criterion. */
export interface OrderEvent {
  event_id: string;
  /** The event type of the message, for example `print.started` */
  event_type: string;
  /** ISO 8601 timestamp of when it happened at the partner, not when the Control Tower received it */
  occurred_at: string;
  /** The Partner that reported it, for example `WAREHOUSE` */
  producer: string;
  /** The data of the event, for example `{ "order_id": "…", "is_priority": true }` for a priority change */
  payload: Prisma.JsonValue;
}

/** The PartnerAction resource: an action the employee started at a partner. */
export interface PartnerAction {
  action_id: string;
  /** Null for an action that is not about one order, such as an extra restock */
  order_id: string | null;
  /** The Partner the command goes to, for example `WAREHOUSE` */
  partner: string;
  action_type: ActionType;
  /** REQUESTED until the partner answers */
  status: ActionStatus;
  /** The reason the employee entered */
  notes: string;
  /** ISO 8601 timestamp of when the employee started the action */
  triggered_at: string;
}

/** The StockTrend resource: the numbers of one week. More fields are added per acceptance criterion. */
export interface StockTrend {
  /** The Monday the week starts on, as `YYYY-MM-DD` */
  week_start_date: string;
  /** Number of orders the webshop received that week */
  order_count: number;
  /** Only when an SKU is asked for: its stock level at the end of the week, or null before its first known level */
  stock_level?: number | null;
}

/** How a KPI is doing: OK is green, WARNING orange and CRITICAL red (products/api-specification.md, Kpi). */
export type KpiStatus = 'OK' | 'WARNING' | 'CRITICAL';

/** The Kpi resource: one number of the KPI overview. More KPIs are added per acceptance criterion. */
export interface Kpi {
  name: 'ON_TIME_PERCENTAGE' | 'OPEN_EXCEPTIONS' | 'AVERAGE_LEAD_TIME_DAYS';
  /** Null when there is no data for it in the period */
  value: number | null;
  /** Null together with the value: no data, so no colour */
  status: KpiStatus | null;
}

/** The PartnerPerformance resource: how many problems one company reported in a period (US-CT-36). */
export interface PartnerPerformance {
  /** The Partner, for example `DHL` */
  partner: string;
  /** The delays it reported: in printing, in a shipment or in a restock */
  delays: number;
  /** The other problems it reported, for example a lost package */
  errors: number;
}

/** The PartnerProblem resource: one of the delays or errors a PartnerPerformance counts (US-CT-36 AC4). */
export interface PartnerProblem {
  /** The event that reported it */
  event_id: string;
  kind: 'DELAY' | 'ERROR';
  /** ExceptionType from products/api-message-design.md, for example `LOST_PACKAGE` */
  exception_type: ExceptionType;
  /** The reason text from the partner */
  reason: string;
  /** ISO 8601 timestamp of when the partner reported it */
  occurred_at: string;
  /** The order it is about; null for a problem of a restock, and for an order the Control Tower doesn't know */
  order_id: string | null;
  order_number: string | null;
  /** The SKU that is short or restocked; null when the problem is not about one SKU */
  sku: string | null;
}

/** The days the insights are about, as dates in Amsterdam; both days are included. */
export interface Period {
  /** The first day, as 00:00 UTC of that date */
  from: Date;
  /** The last day, as 00:00 UTC of that date */
  to: Date;
}

/** Which page of a list is asked for. */
export interface Pagination {
  page: number;
  pageSize: number;
}

/** One page of a list, in the list format of the API spec. */
export interface Page<T> {
  data: T[];
  page: number;
  page_size: number;
  /** Number of items in the whole list, not only on this page. */
  total: number;
}
