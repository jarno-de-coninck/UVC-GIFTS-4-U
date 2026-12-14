import { Router } from 'express';
import { parsePagination } from '../lib/pagination.js';
import {
  createSeasonalThreshold,
  deleteSeasonalThreshold,
  listSeasonalThresholds,
  updateSeasonalThreshold,
} from '../services/seasonalThresholdService.js';

export const seasonalThresholdsRouter = Router();

seasonalThresholdsRouter.get('/', async (req, res, next) => {
  try {
    const pagination = parsePagination(req.query as Record<string, unknown>);
    const result = await listSeasonalThresholds(pagination);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

seasonalThresholdsRouter.post('/', async (req, res, next) => {
  try {
    const created = await createSeasonalThreshold(req.body);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

seasonalThresholdsRouter.put('/:threshold_id', async (req, res, next) => {
  try {
    const updated = await updateSeasonalThreshold(req.params.threshold_id, req.body);
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

seasonalThresholdsRouter.delete('/:threshold_id', async (req, res, next) => {
  try {
    await deleteSeasonalThreshold(req.params.threshold_id);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
