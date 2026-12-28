/**
 * Service instances used by the routes.
 *
 * @module services
 */
import { OrderService } from './OrderService.js';
import { StockService } from './StockService.js';
import { EventService } from './EventService.js';
import { ActionService } from './ActionService.js';
import { TrendService } from './TrendService.js';
import { RestockService } from './RestockService.js';
import { KpiService } from './KpiService.js';
import { NotificationService } from './NotificationService.js';
import { PartnerPerformanceService } from './PartnerPerformanceService.js';
import { ExceptionService } from './ExceptionService.js';

/** Shared order service. */
export const orderService = new OrderService();

/** Shared stock service. */
export const stockService = new StockService();

/** Shared event log service. */
export const eventService = new EventService();

/** Shared partner action service. */
export const actionService = new ActionService();

/** Shared trends service. */
export const trendService = new TrendService();

/** Shared restock order service. */
export const restockService = new RestockService();

/** Shared KPI service. */
export const kpiService = new KpiService();

/** Shared notification service. */
export const notificationService = new NotificationService();

/** Shared partner performance service. */
export const partnerPerformanceService = new PartnerPerformanceService();

/** Shared issue service. */
export const exceptionService = new ExceptionService();
