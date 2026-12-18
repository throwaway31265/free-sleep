// LowDB, stores the schedules in /persistent/free-sleep-data/lowdb/schedulesDB.json
import _ from 'lodash';
import { Low } from 'lowdb';
import { JSONFile } from 'lowdb/node';
import { DailySchedule, Schedules, SideSchedule } from './schedulesSchema.js';
import config from '../config.js';


const defaultDailySchedule: DailySchedule = {
  temperatures: {},
  power: {
    on: '21:00',
    off: '09:00',
    enabled: false,
    onTemperature: 82,
  },
  alarm: {
    time: '09:00',
    vibrationIntensity: 100,
    vibrationPattern: 'rise',
    duration: 10,
    enabled: false,
    alarmTemperature: 82,
  }
};

const defaultSideSchedule: SideSchedule = {
  sunday: defaultDailySchedule,
  monday: defaultDailySchedule,
  tuesday: defaultDailySchedule,
  wednesday: defaultDailySchedule,
  thursday: defaultDailySchedule,
  friday: defaultDailySchedule,
  saturday: defaultDailySchedule,
};

const defaultData: Schedules = {
  left: _.cloneDeep(defaultSideSchedule),
  right: _.cloneDeep(defaultSideSchedule),
};

const file = new JSONFile<Schedules>(`${config.lowDbFolder}schedulesDB.json`);
// Starts with defaults so reads before initSchedulesDB() still see a valid shape.
const schedulesDB = new Low<Schedules>(file, defaultData);

let isSchedulesDBInitialized = false;

// Loads schedules from disk, merges in any new defaults, and writes them back. Must be awaited once at server startup.
export async function initSchedulesDB(): Promise<void> {
  if (isSchedulesDBInitialized) return;
  await schedulesDB.read();
  // Allows us to add default values to the schedules if users have existing schedulesDB.json data
  schedulesDB.data = _.merge({}, defaultData, schedulesDB.data);
  await schedulesDB.write();
  isSchedulesDBInitialized = true;
}

export default schedulesDB;
