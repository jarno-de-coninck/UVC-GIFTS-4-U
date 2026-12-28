import 'dotenv/config';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

const LEGACY_SKUS = ['TSH-001', 'MUG-001', 'PHC-001', 'CSH-001', 'DUV-001', 'STF-001'] as const;

export const DEFAULT_SKUS = [
  {
    sku: 'TSH-WHT-S-001',
    productName: 'T-shirt White S',
    quantityOnHand: 70,
    defaultReorderPoint: 20,
    defaultBatchSize: 40,
    physicalStoreStock: 5,
    physicalStoreMinStock: 3,
  },
  {
    sku: 'TSH-WHT-M-001',
    productName: 'T-shirt White M',
    quantityOnHand: 80,
    defaultReorderPoint: 25,
    defaultBatchSize: 50,
    physicalStoreStock: 6,
    physicalStoreMinStock: 3,
  },
  {
    sku: 'TSH-WHT-L-001',
    productName: 'T-shirt White L',
    quantityOnHand: 75,
    defaultReorderPoint: 20,
    defaultBatchSize: 40,
    physicalStoreStock: 5,
    physicalStoreMinStock: 3,
  },
  {
    sku: 'TSH-WHT-XL-001',
    productName: 'T-shirt White XL',
    quantityOnHand: 60,
    defaultReorderPoint: 15,
    defaultBatchSize: 30,
    physicalStoreStock: 4,
    physicalStoreMinStock: 2,
  },
  {
    sku: 'TSH-BLK-S-001',
    productName: 'T-shirt Black S',
    quantityOnHand: 65,
    defaultReorderPoint: 20,
    defaultBatchSize: 40,
    physicalStoreStock: 5,
    physicalStoreMinStock: 3,
  },
  {
    sku: 'TSH-BLK-M-001',
    productName: 'T-shirt Black M',
    quantityOnHand: 75,
    defaultReorderPoint: 25,
    defaultBatchSize: 50,
    physicalStoreStock: 6,
    physicalStoreMinStock: 3,
  },
  {
    sku: 'TSH-BLK-L-001',
    productName: 'T-shirt Black L',
    quantityOnHand: 65,
    defaultReorderPoint: 20,
    defaultBatchSize: 40,
    physicalStoreStock: 5,
    physicalStoreMinStock: 3,
  },
  {
    sku: 'TSH-BLK-XL-001',
    productName: 'T-shirt Black XL',
    quantityOnHand: 50,
    defaultReorderPoint: 15,
    defaultBatchSize: 30,
    physicalStoreStock: 4,
    physicalStoreMinStock: 2,
  },
  {
    sku: 'MUG-WHT-330ML-001',
    productName: 'Mug White 330 ml',
    quantityOnHand: 110,
    defaultReorderPoint: 50,
    defaultBatchSize: 125,
    physicalStoreStock: 15,
    physicalStoreMinStock: 8,
  },
  {
    sku: 'MUG-BLK-330ML-001',
    productName: 'Mug Black 330 ml',
    quantityOnHand: 90,
    defaultReorderPoint: 50,
    defaultBatchSize: 125,
    physicalStoreStock: 15,
    physicalStoreMinStock: 7,
  },
  {
    sku: 'PHC-BLK-IP15-001',
    productName: 'Phone cover Black iPhone 15',
    quantityOnHand: 50,
    defaultReorderPoint: 20,
    defaultBatchSize: 125,
    physicalStoreStock: 8,
    physicalStoreMinStock: 4,
  },
  {
    sku: 'PHC-BLK-SGS24-001',
    productName: 'Phone cover Black Samsung Galaxy S24',
    quantityOnHand: 45,
    defaultReorderPoint: 20,
    defaultBatchSize: 125,
    physicalStoreStock: 8,
    physicalStoreMinStock: 4,
  },
  {
    sku: 'PHC-CLR-IP15-001',
    productName: 'Phone cover Clear iPhone 15',
    quantityOnHand: 45,
    defaultReorderPoint: 20,
    defaultBatchSize: 125,
    physicalStoreStock: 7,
    physicalStoreMinStock: 4,
  },
  {
    sku: 'PHC-CLR-SGS24-001',
    productName: 'Phone cover Clear Samsung Galaxy S24',
    quantityOnHand: 40,
    defaultReorderPoint: 20,
    defaultBatchSize: 125,
    physicalStoreStock: 7,
    physicalStoreMinStock: 3,
  },
  {
    sku: 'CSH-WHT-40X40-001',
    productName: 'Cushion White 40 x 40 cm',
    quantityOnHand: 85,
    defaultReorderPoint: 40,
    defaultBatchSize: 50,
    physicalStoreStock: 7,
    physicalStoreMinStock: 4,
  },
  {
    sku: 'CSH-WHT-50X50-001',
    productName: 'Cushion White 50 x 50 cm',
    quantityOnHand: 75,
    defaultReorderPoint: 35,
    defaultBatchSize: 50,
    physicalStoreStock: 6,
    physicalStoreMinStock: 4,
  },
  {
    sku: 'CSH-GRY-40X40-001',
    productName: 'Cushion Grey 40 x 40 cm',
    quantityOnHand: 80,
    defaultReorderPoint: 40,
    defaultBatchSize: 50,
    physicalStoreStock: 6,
    physicalStoreMinStock: 4,
  },
  {
    sku: 'CSH-GRY-50X50-001',
    productName: 'Cushion Grey 50 x 50 cm',
    quantityOnHand: 70,
    defaultReorderPoint: 35,
    defaultBatchSize: 50,
    physicalStoreStock: 6,
    physicalStoreMinStock: 3,
  },
  {
    sku: 'DUV-WHT-140X200-001',
    productName: 'Duvet cover White 140 x 200 cm',
    quantityOnHand: 50,
    defaultReorderPoint: 15,
    defaultBatchSize: 25,
    physicalStoreStock: 4,
    physicalStoreMinStock: 3,
  },
  {
    sku: 'DUV-WHT-200X220-001',
    productName: 'Duvet cover White 200 x 220 cm',
    quantityOnHand: 45,
    defaultReorderPoint: 15,
    defaultBatchSize: 25,
    physicalStoreStock: 4,
    physicalStoreMinStock: 2,
  },
  {
    sku: 'DUV-GRY-140X200-001',
    productName: 'Duvet cover Grey 140 x 200 cm',
    quantityOnHand: 50,
    defaultReorderPoint: 15,
    defaultBatchSize: 25,
    physicalStoreStock: 4,
    physicalStoreMinStock: 3,
  },
  {
    sku: 'DUV-GRY-200X220-001',
    productName: 'Duvet cover Grey 200 x 220 cm',
    quantityOnHand: 45,
    defaultReorderPoint: 15,
    defaultBatchSize: 25,
    physicalStoreStock: 3,
    physicalStoreMinStock: 2,
  },
  {
    sku: 'STF-BRN-S-001',
    productName: 'Stuffed animal Brown S',
    quantityOnHand: 65,
    defaultReorderPoint: 40,
    defaultBatchSize: 75,
    physicalStoreStock: 10,
    physicalStoreMinStock: 5,
  },
  {
    sku: 'STF-BRN-M-001',
    productName: 'Stuffed animal Brown M',
    quantityOnHand: 55,
    defaultReorderPoint: 40,
    defaultBatchSize: 75,
    physicalStoreStock: 10,
    physicalStoreMinStock: 5,
  },
] as const;

export async function seedInventory(prisma: PrismaClient): Promise<void> {
  await prisma.inventoryItem.deleteMany({
    where: {
      sku: { in: [...LEGACY_SKUS] },
      stockMovements: { none: {} },
      stockReservations: { none: {} },
      restockOrders: { none: {} },
      seasonalThresholds: { none: {} },
    },
  });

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
