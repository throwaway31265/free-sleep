// This is for storing data in memory when we don't want to update any files in the config.dbFolder
// Updating files in the config.dbFolder will re-trigger job deletion and creation
// This only keeps track of if the alarm is running, since we can't get that programmatically from the pod
import { Low, Memory } from 'lowdb';
import type { BaseStatus } from '../routes/baseControl/baseControlSchema.js';

type SideState = {
  isAlarmVibrating: boolean;
  analyzeSleep: {
    lastRan?: number;
  }
};

type MemoryDB = {
  left: SideState;
  right: SideState;
  baseStatus?: BaseStatus;
};

const defaultMemoryDB: MemoryDB = {
  left: {
    isAlarmVibrating: false,
    analyzeSleep: {
      lastRan: undefined,
    }
  },
  right: {
    isAlarmVibrating: false,
    analyzeSleep: {
      lastRan: undefined,
    }
  },
};

const adapter = new Memory<MemoryDB>();
const memoryDB = new Low<MemoryDB>(adapter, defaultMemoryDB);

let isMemoryDBInitialized = false;

// Loads the in-memory state with defaults. Must be awaited once at server startup before any reads or writes.
export async function initMemoryDB(): Promise<void> {
  if (isMemoryDBInitialized) return;
  await memoryDB.read();
  memoryDB.data = memoryDB.data || defaultMemoryDB;
  await memoryDB.write();
  isMemoryDBInitialized = true;
}

export default memoryDB;
