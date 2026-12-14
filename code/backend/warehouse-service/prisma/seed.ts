import 'dotenv/config';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

export const DEFAULT_SKUS = [
  {
    sku: 'TSH-001',
    productName: 'T-shirt',
    quantityOnHand: 540,
    defaultReorderPoint: 150,
    defaultBatchSize: 300,
    physicalStoreStock: 40,
    physicalStoreMinStock: 20,
  },
  {
    sku: 'MUG-001',
    productName: 'Mug',
    quantityOnHand: 200,
    defaultReorderPoint: 100,
    defaultBatchSize: 250,
    physicalStoreStock: 30,
    physicalStoreMinStock: 15,
  },
  {
    sku: 'PHC-001',
    productName: 'Phone cover',
    quantityOnHand: 180,
    defaultReorderPoint: 80,
    defaultBatchSize: 500,
    physicalStoreStock: 30,
    physicalStoreMinStock: 15,
  },
  {
    sku: 'CSH-001',
    productName: 'Cushion',
    quantityOnHand: 310,
    defaultReorderPoint: 150,
    defaultBatchSize: 200,
    physicalStoreStock: 25,
    physicalStoreMinStock: 15,
  },
  {
    sku: 'DUV-001',
    productName: 'Duvet cover',
    quantityOnHand: 190,
    defaultReorderPoint: 60,
    defaultBatchSize: 100,
    physicalStoreStock: 15,
    physicalStoreMinStock: 10,
  },
  {
    sku: 'STF-001',
    productName: 'Stuffed animal',
    quantityOnHand: 120,
    defaultReorderPoint: 80,
    defaultBatchSize: 150,
    physicalStoreStock: 20,
    physicalStoreMinStock: 10,
  },
] as const;

export async function seedInventory(prisma: PrismaClient): Promise<void> {
  for (const item of DEFAULT_SKUS) {
    await prisma.inventoryItem.upsert({
      where: { sku: item.sku },
      update: {},
      create: item,
    });
  }
}

async function main(): Promise<void> {
  const adapter = new PrismaBetterSqlite3({
    url: process.env.DATABASE_URL || 'file:./data/database.sqlite',
  });
  const prisma = new PrismaClient({ adapter });

  try {
    console.log('Seeding warehouse inventory...');
    await seedInventory(prisma);
    console.log(`Seeded ${DEFAULT_SKUS.length} SKUs.`);
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectRun =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isDirectRun) {
  main().catch((err) => {
    console.error('Warehouse seed failed:', err);
    process.exit(1);
  });
}
