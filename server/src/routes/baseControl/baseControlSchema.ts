// Shared with the app (app/src/api/baseControl.ts), so keep it free of server-only imports.
import { z } from 'zod';

export const MAX_HEAD_ANGLE = 60;
export const MAX_FEET_ANGLE = 45;

export const BasePositionSchema = z.object({
  head: z
    .number()
    .min(0, { message: 'Head angle must be at least 0°' })
    .max(MAX_HEAD_ANGLE, { message: `Head angle cannot exceed ${MAX_HEAD_ANGLE}°` }),
  feet: z
    .number()
    .min(0, { message: 'Feet angle must be at least 0°' })
    .max(MAX_FEET_ANGLE, { message: `Feet angle cannot exceed ${MAX_FEET_ANGLE}°` }),
  feedRate: z
    .number()
    .min(30, { message: 'Feed rate must be at least 30' })
    .max(100, { message: 'Feed rate cannot exceed 100' })
    .optional()
    .default(50),
});

export const BasePresetSchema = z.enum(['flat', 'sleep', 'relax', 'read']);

export const BaseStatusSchema = z.object({
  head: z.number(),
  feet: z.number(),
  isMoving: z.boolean(),
  lastUpdate: z.string(),
  isConfigured: z.boolean().optional(),
});

export type BasePosition = z.infer<typeof BasePositionSchema>;
export type BasePreset = z.infer<typeof BasePresetSchema>;
export type BaseStatus = z.infer<typeof BaseStatusSchema>;
