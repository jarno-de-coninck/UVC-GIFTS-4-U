import type { OrderStatus } from './status.js';
import type { Partner } from './partners.js';
import type { ExceptionType, FollowUpStatus } from './exceptions.js';
import type { ReturnOutcome, ReturnReason, ReturnStep } from './returns.js';

/** The OrderException resource of the Control Tower API: a problem a partner reported on an order. */
export type OrderException = {
  exception_id: string;
  exception_type: ExceptionType;
  /** ISO 8601 timestamp of the new expected delivery date of a delay; null for other exceptions */
  revised_delivery_date: string | null;
  /** The SKU that is short, for an OUT_OF_STOCK issue; null for other exceptions */
  sku: string | null;
  /** ISO 8601 timestamp of the earliest expected delivery of an open restock order for that SKU; null when none is expected */
  expected_restock_date: string | null;
  /** ISO 8601 timestamp of when the partner reported it */
  created_at: string;
  /** The partner that reported it and has to solve it (US-CT-10); null when the sender is not a supply chain partner */
  responsible_partner: Partner | null;
};

/** An OrderException in the list of all issues: with its order and how far its follow-up is (US-CT-31). */
export type ListedException = OrderException & {
  /** The order it is about */
  order_id: string;
  order_number: string;
  /** What went wrong, in the words of the partner */
  reason: string;
  follow_up_status: FollowUpStatus;
  /** Who solves it: a person or a partner; null when nobody is assigned */
  assigned_to: string | null;
};

/** The body of `PATCH /exceptions/{exception_id}`: a field that is left out stays the same. */
export type ExceptionChange = Partial<Pick<ListedException, 'assigned_to' | 'follow_up_status'>>;

/** The newest return of an order, as part of a TrackedOrder. */
export type OrderReturn = {
  return_id: string;
  /** How far the return is */
  step: ReturnStep;
  /** Why the customer returns it */
  reason: ReturnReason;
  /** What the webshop agreed with the customer; null until it is agreed */
  outcome: ReturnOutcome | null;
};

/** One item of a TrackedOrder. */
export type OrderItem = {
  order_item_id: string;
  sku: string;
  /** How many the customer ordered: the most a reprint can be for */
  quantity: number;
};

/** The TrackedOrder resource of the Control Tower API (products/api-specification.md). */
export type TrackedOrder = {
  order_id: string;
  order_number: string;
  customer_type: 'B2B' | 'B2C';
  /** True for a priority order: every B2B order, until the employee changes it (US-CT-14, US-CT-16) */
  is_priority: boolean;
  /** The SKU of every product in the order */
  skus: string[];
  /** Every item of the order, so an action such as a reprint can name the item */
  items: OrderItem[];
  /** The latest happy flow step of the order */
  current_status: OrderStatus;
  /** ISO 8601 timestamp, for example `2026-12-02T17:00:00.000Z` */
  promised_delivery_date: string;
  /** ISO 8601 timestamp of the latest event about the order */
  last_updated_at: string;
  /** The partner that has to act next; null for an order without one */
  responsible_partner: Partner | null;
  /** The exceptions that are not resolved, oldest first */
  open_exceptions: OrderException[];
  /** The newest return of the order; null for an order without a return */
  latest_return: OrderReturn | null;
  /** The employee's own note on the order (US-CT-21 AC8); null until one is saved */
  notes: string | null;
  /** True while the order is flagged by the employee (US-CT-25) */
  is_flagged: boolean;
};

/** The OrderEvent resource of the Control Tower API: one event in the timeline of an order. */
export type OrderEvent = {
  event_id: string;
  /** The event type of the message, for example `print.started` */
  event_type: string;
  /** ISO 8601 timestamp of when it happened at the partner */
  occurred_at: string;
  /** The partner that reported it */
  producer: Partner;
  /** The data of the event, for example `{ is_priority: true }` for a priority change */
  payload: Record<string, unknown>;
};

/** The Notification resource of the Control Tower API: tells the employee about an issue on an order (US-CT-27), or that it takes too long (US-CT-29). */
export type Notification = {
  notification_id: string;
  /** The order it is about */
  order_id: string;
  order_number: string;
  /** Null for a lead time alert, which is not about an issue */
  exception_type: ExceptionType | null;
  /** The reason in the words of the partner, or the current and the promised lead time */
  message: string;
  /** The partner that has to solve it, or has to act next on a late order; null when the sender is not a supply chain partner */
  responsible_partner: Partner | null;
  is_read: boolean;
  /** ISO 8601 timestamp of when the Control Tower made the notification */
  sent_at: string;
};

/** One page of a list endpoint of the Control Tower API, in the list format of the API spec. */
export type Page<T> = {
  data: T[];
  /** The page number, counted from 1 */
  page: number;
  page_size: number;
  /** How many items there are on all pages together */
  total: number;
};

/** The body of `POST /actions` for a reprint of one order item. */
export type ReprintRequest = {
  action_type: 'REPRINT';
  order_id: string;
  order_item_id: string;
  quantity: number;
  /** Why the item is printed again, for example a misprint */
  reason: string;
};

/** The body of `POST /actions` for an extra restock of one SKU, on top of the automatic restocks. */
export type ExtraRestockRequest = {
  action_type: 'EXTRA_RESTOCK';
  sku: string;
  quantity: number;
  /** Why the extra stock is needed, for example a seasonal peak */
  reason: string;
};

/** The body of `POST /actions` for a new delivery attempt; the API adds the tracking number of the parcel. */
export type RedeliveryRequest = {
  action_type: 'REDELIVERY';
  order_id: string;
  /** Why DHL delivers again, for example the customer was not home */
  reason: string;
};

/** The body of `POST /actions`: `action_type` decides which other fields it has. */
export type ActionRequest = ReprintRequest | ExtraRestockRequest | RedeliveryRequest;

/** The days the insights are about (US-CT-34 AC3), both as YYYY-MM-DD and both included. */
export type Period = {
  /** The first day, for example "2026-09-07" */
  from: string;
  /** The last day, for example "2026-11-29" */
  to: string;
};

/** The StockTrend resource of the Control Tower API: the numbers of one week. */
export type StockTrend = {
  /** The Monday the week starts on, for example "2026-11-23" */
  week_start_date: string;
  /** Number of orders the webshop received that week */
  order_count: number;
  /** Only when an SKU is asked for: its stock level at the end of the week, or null before its first known level */
  stock_level?: number | null;
};

/** How a KPI is doing: OK is on target, WARNING off target and CRITICAL far off. */
export type KpiStatus = 'OK' | 'WARNING' | 'CRITICAL';

/** The Kpi resource of the Control Tower API: one number of the KPI overview. More KPIs are added per acceptance criterion. */
export type Kpi = {
  name: 'ON_TIME_PERCENTAGE' | 'OPEN_EXCEPTIONS' | 'AVERAGE_LEAD_TIME_DAYS';
  /** Null when there is no data for it in the period */
  value: number | null;
  /** Null together with the value */
  status: KpiStatus | null;
};

/** The PartnerPerformance resource of the Control Tower API: how many problems one company reported in a period (US-CT-36). */
export type PartnerPerformance = {
  partner: Partner;
  /** The delays it reported: in printing, in a shipment or in a restock */
  delays: number;
  /** The other problems it reported, for example a lost package */
  errors: number;
};

/** The PartnerProblem resource of the Control Tower API: one of the delays or errors of a company (US-CT-36 AC4). */
export type PartnerProblem = {
  event_id: string;
  kind: 'DELAY' | 'ERROR';
  exception_type: ExceptionType;
  /** The reason text from the partner */
  reason: string;
  /** ISO 8601 timestamp of when the partner reported it */
  occurred_at: string;
  /** Null for a problem of a restock, and for an order the Control Tower doesn't know */
  order_id: string | null;
  order_number: string | null;
  /** The SKU that is short or restocked; null when the problem is not about one SKU */
  sku: string | null;
};

/** The StockItem resource of the Control Tower API: the last known stock of one SKU. */
export type StockItem = {
  sku: string;
  product_name: string;
  /** What is left to sell */
  current_stock: number;
  /** Below it, the Warehouse orders new stock */
  reorder_point: number;
  /** True when current_stock is below reorder_point */
  is_stock_risk: boolean;
};

/** The RestockOverview resource of the Control Tower API: a restock order of the Warehouse at Hong Kong Novelty Goods. */
export type RestockOverview = {
  restock_order_id: string;
  sku: string;
  quantity_ordered: number;
  status: 'ORDERED' | 'CONFIRMED' | 'IN_TRANSIT' | 'DELIVERED';
  /** The revised date after a delay; null until Hong Kong Novelty Goods confirms */
  expected_delivery_date: string | null;
  /** Why the expected delivery date moved; null while the restock order has no delay */
  delay_reason: string | null;
  last_updated_at: string;
};
