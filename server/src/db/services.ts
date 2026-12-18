// LowDB, stores the schedules in /persistent/free-sleep-data/lowdb/schedulesDB.json
import _ from 'lodash';
import { Low } from 'lowdb';
import { JSONFile } from 'lowdb/node';
import { Services } from './servicesSchema.js';
import config from '../config.js';


export const defaultServicesData: Services = {
  biometrics: {
    enabled: false,
    jobs: {
      installation: {
        name: 'Biometrics installation',
        message: '',
        status: 'not_started',
        description: 'Whether or not biometrics was installed successfully',
        timestamp: '',
      },
      stream: {
        name: 'Biometrics stream',
        message: '',
        status: 'not_started',
        description: 'Consumes the sensor data as a stream and calculates biometrics',
        timestamp: '',
      },
      analyzeSleepLeft: {
        name: 'Analyze sleep - left',
        message: '',
        status: 'not_started',
        description: 'Analyzes sleep period',
        timestamp: '',
      },
      analyzeSleepRight: {
        name: 'Analyze sleep - right',
        message: '',
        status: 'not_started',
        description: 'Analyzes sleep period',
        timestamp: '',
      },
      calibrateLeft: {
        name: 'Calibration job - Left',
        message: '',
        status: 'not_started',
        description: 'Calculates presence thresholds for cap sensor data',
        timestamp: '',
      },
      calibrateRight: {
        name: 'Calibration job - Right',
        message: '',
        status: 'not_started',
        description: 'Calculates presence thresholds for cap sensor data',
        timestamp: '',
      }
    }
  }
};


const file = new JSONFile<Services>(`${config.lowDbFolder}servicesDB.json`);
// Starts with defaults so reads before initServicesDB() still see a valid shape.
const servicesDB = new Low<Services>(file, defaultServicesData);

let isServicesDBInitialized = false;

// Loads services from disk, merges in any new defaults, and writes them back. Must be awaited once at server startup.
export async function initServicesDB(): Promise<void> {
  if (isServicesDBInitialized) return;
  await servicesDB.read();
  // Allows us to add default values to the services if users have existing servicesDB.json data
  // Drops the removed sentryLogging flag so old servicesDB.json files do not keep it around
  servicesDB.data = _.omit(_.merge({}, defaultServicesData, servicesDB.data), 'sentryLogging') as Services;
  await servicesDB.write();
  isServicesDBInitialized = true;
}

export default servicesDB;
