// LowDB, stores the schedules in /persistent/free-sleep-data/lowdb/settingsDB.json
import _ from 'lodash';
import { Low } from 'lowdb';
import { JSONFile } from 'lowdb/node';

import { Settings, SideSettings } from './settingsSchema.js';
import config from '../config.js';

const defaultSideSettings: SideSettings = {
  name: 'Side',
  awayMode: false,
  scheduleOverrides: {
    temperatureSchedules: {
      disabled: false,
      expiresAt: ''
    },
    alarm: {
      disabled: false,
      timeOverride: '',
      expiresAt: '',
    }
  },
  taps: {
    doubleTap: {
      type: 'temperature',
      change: 'decrement',
      amount: 1,
    },
    tripleTap: {
      type: 'temperature',
      change: 'increment',
      amount: 1,
    },
    quadTap: {
      type: 'alarm',
      behavior: 'dismiss',
      snoozeDuration: 60,
      inactiveAlarmBehavior: 'power',
    },
  }
};

const defaultData: Settings = {
  id: crypto.randomUUID(),
  timeZone: 'UTC',
  temperatureFormat: 'fahrenheit',
  rebootDaily: true,
  left: {
    ..._.cloneDeep(defaultSideSettings),
    name: 'Left',
  },
  right: {
    ..._.cloneDeep(defaultSideSettings),
    name: 'Right',
  },
  primePodDaily: {
    enabled: false,
    time: '14:00',
  },
};

const file = new JSONFile<Settings>(`${config.lowDbFolder}settingsDB.json`);
// Starts with defaults so reads before initSettingsDB() still see a valid shape.
const settingsDB = new Low<Settings>(file, defaultData);

let isSettingsDBInitialized = false;

// Loads settings from disk, merges in any new defaults, and writes them back. Must be awaited once at server startup.
export async function initSettingsDB(): Promise<void> {
  if (isSettingsDBInitialized) return;
  await settingsDB.read();
  // Allows us to add default values to the settings if users have existing settingsDB.json data
  settingsDB.data = _.merge({}, defaultData, settingsDB.data);
  await settingsDB.write();
  isSettingsDBInitialized = true;
}

export default settingsDB;
