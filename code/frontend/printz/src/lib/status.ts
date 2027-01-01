/**
 * Readable label per print job status (products/api-specification.md, PrintJob).
 * The label is text, so a status never relies on colour alone.
 */
export const STATUS = {
  WAITING_FOR_BLANKS: { label: 'Waiting for blanks' },
  QUEUED: { label: 'Queued' },
  PRINTING: { label: 'Printing' },
  PRINTED: { label: 'Printed' },
  READY_TO_SHIP: { label: 'Ready to ship' },
  FAILED: { label: 'Failed' }
} as const;

/** The status of a print job, as `status` in the API. */
export type PrintJobStatus = keyof typeof STATUS;
