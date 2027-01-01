import type { PrintJobStatus } from './status.js';

/** One order line of a print job: the product, how many and what is printed on it (`text` for TEXT, `asset_url` for PHOTO and LOGO). */
export type PrintJobItem = {
  order_item_id: string;
  sku: string;
  quantity: number;
  personalisation: { type: 'TEXT' | 'PHOTO' | 'LOGO'; text?: string; asset_url?: string };
};

/** The PrintJob resource of the PRINTZ API (products/api-specification.md). */
export type PrintJob = {
  print_job_id: string;
  order_id: string;
  order_number: string;
  /** True for a B2B order: it goes before every B2C order in the queue */
  is_priority: boolean;
  is_reprint: boolean;
  action_id: string | null;
  status: PrintJobStatus;
  ship_to: { street: string; postal_code: string; city: string; country: string };
  /** ISO 8601 timestamp; null until the job is planned */
  scheduled_date: string | null;
  /** ISO 8601 timestamp, for example `2026-12-16T10:00:00.000Z` */
  expected_ready_date: string;
  created_at: string;
  /** ISO 8601 timestamp; null until the job is printed */
  completed_at: string | null;
  items: PrintJobItem[];
};

/** The ScenarioResult of the API: the orders that got an exception. */
export type ScenarioResult = { affected_order_ids: string[] };

/** The printer while it is broken down: why, since when and when the repair is expected (ISO 8601 timestamps). */
export type BrokenDownMachine = { status: 'BROKEN_DOWN'; reason: string; broke_down_at: string; expected_repair_at: string };

/** The MachineState of the API: is the printer working, or broken down until the repair is confirmed. */
export type MachineState = { status: 'WORKING' } | BrokenDownMachine;

/**
 * The DailyCapacity resource of the API (US-PZ-06): how many print jobs fit on one day, and how many are planned on it.
 * A new print job is planned on the first day from today that still has room (US-PZ-06 AC2).
 */
export type DailyCapacity = {
  /** The day as `YYYY-MM-DD` */
  capacity_date: string;
  max_jobs_per_day: number;
  planned_jobs: number;
  updated_at: string;
};
