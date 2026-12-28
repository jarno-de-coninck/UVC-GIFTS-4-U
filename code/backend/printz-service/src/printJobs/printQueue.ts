/**
 * The print queue (US-PZ-04): the order in which PRINTZ prints its jobs.
 *
 * @module printJobs/printQueue
 */
import type { PrismaClient } from '../generated/prisma/client.js';
import type { Page, Pagination } from '../lib/pagination.js';
import type { PrintJobWithItems } from './printJobResource.js';

/**
 * Queue order: B2B priority jobs before B2C jobs (AC1), and within each group
 * in order of arrival (AC2). The print job id only decides between two jobs
 * that arrived at exactly the same moment, so the order is always the same.
 */
const QUEUE_ORDER = [{ isPriority: 'desc' }, { createdAt: 'asc' }, { printJobId: 'asc' }] as const;

/**
 * One page of the print jobs with their order lines, in queue order.
 *
 * The first `QUEUED` job in this list is the next one to print, so when there
 * is a B2B job in the queue, that is always a B2B job (AC3). Jobs in any other
 * status are listed too, so the queue page can show their status.
 *
 * @param db - Prisma client of the PRINTZ database.
 * @param pagination - Which page, and how many jobs per page.
 */
export async function listPrintQueue(db: PrismaClient, { page, page_size }: Pagination): Promise<Page<PrintJobWithItems>> {
  // One transaction, so the page and the total come from the same moment
  const [jobs, total] = await db.$transaction([
    db.printJob.findMany({ include: { items: true }, orderBy: [...QUEUE_ORDER], skip: (page - 1) * page_size, take: page_size }),
    db.printJob.count(),
  ]);
  return { data: jobs, page, page_size, total };
}

/**
 * One print job with its order lines, or null when it does not exist.
 *
 * @param db - Prisma client of the PRINTZ database.
 * @param printJobId - The print job to find.
 */
export function findPrintJob(db: PrismaClient, printJobId: string): Promise<PrintJobWithItems | null> {
  return db.printJob.findUnique({ where: { printJobId }, include: { items: true } });
}
