import { Router } from 'express';
import { parsePagination } from '../lib/pagination.js';
import { getInventoryBySku, listInventory } from '../services/inventoryService.js';
import { listStockMovements } from '../services/stockMovementService.js';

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
