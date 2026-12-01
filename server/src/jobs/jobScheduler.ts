import path from 'path';
import chokidar from 'chokidar';
import moment from 'moment-timezone';
import schedule from 'node-schedule';

import config from '../config.js';
import logger from '../logger.js';
import schedulesDB from '../db/schedules.js';
import serverStatus from '../serverStatus.js';
import settingsDB from '../db/settings.js';
import { DayOfWeek, Side } from '../db/schedulesSchema.js';
import { isSystemDateValid } from './isSystemDateValid.js';
import { scheduleAlarm, scheduleAlarmOverride } from './alarmScheduler.js';
import { schedulePowerOffAndSleepAnalysis, schedulePowerOn } from './powerScheduler.js';
import { schedulePrimingRebootAndCalibration } from './primeScheduler.js';
import { scheduleTemperatures } from './temperatureScheduler.js';


async function setupJobs() {
  try {
    if (serverStatus.status.jobs.status === 'started') {
      logger.debug('Job setup already running, skipping duplicate execution.');
      return;
    }
    serverStatus.status.jobs.status = 'started';


    // Clear existing jobs
    logger.info('Canceling old jobs...');
    Object.keys(schedule.scheduledJobs).forEach((jobName) => {
      schedule.cancelJob(jobName);
    });
    await schedule.gracefulShutdown();

    await settingsDB.read();
    await schedulesDB.read();

    moment.tz.setDefault(settingsDB.data.timeZone || 'UTC');

    const schedulesData = schedulesDB.data;
    const settingsData = settingsDB.data;

    logger.info('Scheduling jobs...');
    scheduleAlarmOverride(settingsData, 'left');
    scheduleAlarmOverride(settingsData, 'right');
    Object.entries(schedulesData).forEach(([side, sideSchedule]) => {
      Object.entries(sideSchedule).forEach(([day, schedule]) => {
        schedulePowerOn(settingsData, side as Side, day as DayOfWeek, schedule.power);
        schedulePowerOffAndSleepAnalysis(settingsData, side as Side, day as DayOfWeek, schedule.power);
        scheduleTemperatures(settingsData, side as Side, day as DayOfWeek, schedule);
        scheduleAlarm(settingsData, side as Side, day as DayOfWeek, schedule);
      });
    });
    schedulePrimingRebootAndCalibration(settingsData);

    logger.info('Done scheduling jobs!');
    serverStatus.status.alarmSchedule.status = 'healthy';
    serverStatus.status.jobs.status = 'healthy';
    serverStatus.status.jobs.message = '';
    serverStatus.status.primeSchedule.status = 'healthy';
    serverStatus.status.powerSchedule.status = 'healthy';
    serverStatus.status.rebootSchedule.status = 'healthy';
    serverStatus.status.temperatureSchedule.status = 'healthy';
  } catch (error: unknown) {
    serverStatus.status.jobs.status = 'failed';
    const message = error instanceof Error ? error.message : String(error);
    logger.error(error);
    serverStatus.status.jobs.message = message;
  }
}

let RETRY_COUNT = 0;
let retryTimeout: NodeJS.Timeout | undefined;

// Retries until the system clock syncs instead of giving up permanently after 100s.
function waitForValidDateAndSetupJobs() {
  if (retryTimeout) {
    clearTimeout(retryTimeout);
    retryTimeout = undefined;
  }

  if (isSystemDateValid()) {
    RETRY_COUNT = 0;
    serverStatus.status.systemDate.status = 'healthy';
    serverStatus.status.systemDate.message = '';
    logger.info('System date is valid. Setting up jobs...');
    void setupJobs();
    return;
  }

  RETRY_COUNT++;
  const delayMs = RETRY_COUNT <= 24 ? 5_000 : 15_000;
  serverStatus.status.systemDate.status = 'retrying';
  const message = `System date not yet valid (${new Date().toISOString()}). Retrying in ${delayMs / 1_000}s... (Attempt #${RETRY_COUNT})`;
  serverStatus.status.systemDate.message = message;

  if (RETRY_COUNT === 1) {
    logger.info(message);
  } else if (RETRY_COUNT === 24 || RETRY_COUNT % 120 === 0) {
    logger.warn(message);
  } else {
    logger.debug(message);
  }

  retryTimeout = setTimeout(waitForValidDateAndSetupJobs, delayMs);
}


// Monitor the JSON file and refresh jobs on change
chokidar.watch(config.lowDbFolder).on('change', (changedPath) => {
  const fileName = path.basename(changedPath);
  if (fileName === 'servicesDB.json') {
    logger.info(`Skipping restarting jobs for DB change: ${fileName}`);
    return;
  } else {
    logger.info(`Detected DB change, reloading... ${fileName}`);
  }

  if (serverStatus.status.systemDate.status === 'healthy' && isSystemDateValid()) {
    if (retryTimeout) {
      clearTimeout(retryTimeout);
      retryTimeout = undefined;
    }
    void setupJobs();
  } else {
    waitForValidDateAndSetupJobs();
  }
});

// Initial job setup
waitForValidDateAndSetupJobs();
