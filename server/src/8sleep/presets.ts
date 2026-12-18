import type { BasePosition, BasePreset } from '../routes/baseControl/baseControlSchema.js';

// Single source of truth for elevation presets; the app imports this file directly.
export const BASE_PRESETS: Record<BasePreset, BasePosition> = {
  flat: { head: 0, feet: 0, feedRate: 50 },
  sleep: { head: 1, feet: 5, feedRate: 50 },
  relax: { head: 30, feet: 15, feedRate: 50 },
  read: { head: 40, feet: 0, feedRate: 50 },
};
