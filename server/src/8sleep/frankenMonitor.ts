import moment from 'moment-timezone';
import logger from '../logger.js';
import settingsDB from '../db/settings.js';
import { connectFranken, Franken } from './frankenServer.js';
import { wait } from './promises.js';
import { DeviceStatus, Version } from '../routes/deviceStatus/deviceStatusSchema.js';
import { Side } from '../db/schedulesSchema.js';
import { Gesture, GestureSchema } from '../db/settingsSchema.js';
import { updateDeviceStatus } from '../routes/deviceStatus/updateDeviceStatus.js';
import { DeepPartial } from 'ts-essentials';
import serverStatus from '../serverStatus.js';



export class FrankenMonitor {
  private isRunning: boolean;
  private deviceStatus?: DeviceStatus;

  constructor() {
    this.isRunning = false;
    this.deviceStatus = undefined;
  }

  public async start() {
    if (this.isRunning) {
      logger.warn('FrankenMonitor is already running');
      return;
    }
    this.isRunning = true;
    this.frankenLoop().catch(error => {
      logger.error(error);
      serverStatus.status.frankenMonitor.status = 'failed';
      serverStatus.status.frankenMonitor.message = String(error);
      serverStatus.status.frankenMonitor.timestamp = moment.tz().format();
    });
  }

  public stop() {
    if (!this.isRunning) return;
    logger.debug('Stopping FrankenMonitor loop');
    this.isRunning = false;
  }

  private async processGesture(side: Side, gesture: Gesture) {
    const behavior = settingsDB.data[side].taps[gesture];
    if (behavior.type === 'temperature') {
      const currentTemperatureTarget = this.deviceStatus![side].targetTemperatureF;
      let newTemperatureTargetF;
      const change = behavior.amount;
      if (behavior.change === 'increment') {
        newTemperatureTargetF = currentTemperatureTarget + change;
      } else {
        newTemperatureTargetF = currentTemperatureTarget + (-1 * change);
      }
      logger.debug(`Processing gesture temperature change for ${side}. ${currentTemperatureTarget} -> ${newTemperatureTargetF}`);
      return await updateDeviceStatus({ [side]: { targetTemperatureF: newTemperatureTargetF } } as DeepPartial<DeviceStatus>);
    } else if (behavior.type) {
      // TODO: Add alarm handling
      logger.warn('Skipping gesture...');
    }
  }

  private processGesturesForSide(nextDeviceStatus: DeviceStatus, side: Side) {
    try {
      for (const gesture of GestureSchema.options) {
        if (nextDeviceStatus[side].taps?.[gesture] !== this?.deviceStatus?.[side].taps?.[gesture]) {
          this.processGesture(side, gesture);
        }
      }
    } catch (error) {
      logger.error(error);
    }
  }

  private async processGestures(nextDeviceStatus: DeviceStatus) {
    if (!this.deviceStatus) {
      logger.warn('Missing current deviceStatus, exiting...');
      return;
    }

    this.processGesturesForSide(nextDeviceStatus, 'left');
    this.processGesturesForSide(nextDeviceStatus, 'right');
  }


  private async frankenLoop() {
    let initialized = false;
    // No point in querying device status every 3 seconds for checking the prime status...
    while (this.isRunning) {
      let activeFranken: Franken | undefined;
      try {
        if (!initialized || !this.deviceStatus) {
          activeFranken = await connectFranken();
          this.deviceStatus = await activeFranken.getDeviceStatus(false);
          const hasGestures = this.deviceStatus.coverVersion !== Version.Pod3;
          if (hasGestures) {
            this.deviceStatus = await activeFranken.getDeviceStatus(true);
            logger.debug(`Gestures supported for ${this.deviceStatus.coverVersion}`);
          } else {
            logger.debug(`Gestures not supported for ${this.deviceStatus.coverVersion}`);
          }
          initialized = true;
          serverStatus.status.franken.status = 'healthy';
          serverStatus.status.franken.message = '';
          serverStatus.status.frankenMonitor.status = 'healthy';
          serverStatus.status.frankenMonitor.message = '';
          serverStatus.status.frankenMonitor.timestamp = moment.tz().format();
        }

        while (this.isRunning) {
          const hasGestures = this.deviceStatus.coverVersion !== Version.Pod3;
          const waitTime = hasGestures ? 2_000 : 60_000;
          await wait(waitTime);
          if (!this.isRunning) break;
          activeFranken = await connectFranken();
          const nextDeviceStatus = await activeFranken.getDeviceStatus(hasGestures);
          await settingsDB.read();
          if (hasGestures) {
            await this.processGestures(nextDeviceStatus);
          }
          this.deviceStatus = nextDeviceStatus;
          serverStatus.status.franken.status = 'healthy';
          serverStatus.status.franken.message = '';
          serverStatus.status.frankenMonitor.status = 'healthy';
          serverStatus.status.frankenMonitor.message = '';
          serverStatus.status.frankenMonitor.timestamp = moment.tz().format();
        }
      } catch (error) {
        initialized = false;
        this.deviceStatus = undefined;
        activeFranken?.close();
        const message = error instanceof Error ? error.message : String(error);
        serverStatus.status.frankenMonitor.status = 'failed';
        serverStatus.status.frankenMonitor.message = message;
        serverStatus.status.frankenMonitor.timestamp = moment.tz().format();
        logger.error(`FrankenMonitor disconnected (retrying in 5s): ${message}`);
        await wait(5_000);
      }
    }
    logger.debug('FrankenMonitor loop exited');
  }
}

