import express, { Request, Response } from 'express';
import { BASE_PRESETS } from '../../8sleep/presets.js';
import { getTrimixBase } from '../../8sleep/trimixBaseControl.js';
import memoryDB from '../../db/memoryDB.js';
import logger from '../../logger.js';
import { BasePositionSchema, BasePresetSchema } from './baseControlSchema.js';

const router = express.Router();

// GET /api/base-control - last known position read from memory, plus whether a base is configured
router.get('/base-control', async (_req: Request, res: Response) => {
  try {
    const isConfigured = await getTrimixBase().isConfigured();
    const baseStatus = memoryDB.data?.baseStatus ?? {
      head: 0,
      feet: 0,
      isMoving: false,
      lastUpdate: new Date().toISOString(),
    };

    res.json({ ...baseStatus, isConfigured });
  } catch (error) {
    logger.error('Error getting base status:', error);
    res.status(500).json({ error: 'Failed to get base status' });
  }
});

// POST /api/base-control - move to an explicit head/feet angle
router.post('/base-control', async (req: Request, res: Response) => {
  const parsedPosition = BasePositionSchema.safeParse(req.body);
  if (!parsedPosition.success) {
    const details = parsedPosition.error.issues.map((issue) => issue.message).join(' ');
    res.status(400).json({ error: 'Validation error', details });
    return;
  }

  try {
    logger.info('Received base position: %s', parsedPosition.data);
    // Position and movement status are updated by BLE notifications, not here.
    await getTrimixBase().setPosition(parsedPosition.data);
    res.json({ success: true, position: parsedPosition.data });
  } catch (error) {
    logger.error('Error setting base position:', error);
    res.status(500).json({ error: 'Failed to set base position' });
  }
});

// POST /api/base-control/preset - move to one of the named presets
router.post('/base-control/preset', async (req: Request, res: Response) => {
  const parsedPreset = BasePresetSchema.safeParse(req.body?.preset);
  if (!parsedPreset.success) {
    res.status(400).json({ error: 'Invalid preset' });
    return;
  }

  const preset = parsedPreset.data;
  const position = BASE_PRESETS[preset];

  try {
    logger.info(`Setting base to ${preset} preset:`, position);
    await getTrimixBase().setPosition(position);
    res.json({ success: true, preset, position });
  } catch (error) {
    logger.error('Error setting base preset:', error);
    res.status(500).json({ error: 'Failed to set base preset' });
  }
});

// POST /api/base-control/stop - halt all motor movement
router.post('/base-control/stop', async (_req: Request, res: Response) => {
  try {
    logger.info('Emergency stop requested');
    await getTrimixBase().stop();
    res.json({ success: true, message: 'Stop command sent' });
  } catch (error) {
    logger.error('Error stopping base:', error);
    res.status(500).json({ error: 'Failed to stop base' });
  }
});

export default router;
