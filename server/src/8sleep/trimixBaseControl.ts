import { readFile } from 'fs/promises';
import memoryDB from '../db/memoryDB.js';
import logger from '../logger.js';
import { assertBluetoothCtlAvailable, BleProcess, spawnBluetoothCtl } from './bluetoothctlProcess.js';

// Configuration file path. Overridable via BASE_CONFIG_PATH; falls back to the default when unset or empty.
const DEFAULT_BASE_CONFIG_PATH = '/persistent/AdjustableBaseConfiguration.json';
const BASE_CONFIG_PATH = process.env.BASE_CONFIG_PATH?.trim() || DEFAULT_BASE_CONFIG_PATH;

interface BaseConfiguration {
  Address: string;
  SplitBase: boolean;
}

// --- Angle-to-Ticks conversion maps from C# source ---
const torsoAngleMap = new Map<number, number>([
  [0, 0],
  [1, 24],
  [2, 48],
  [3, 72],
  [4, 96],
  [5, 120],
  [6, 144],
  [7, 168],
  [8, 192],
  [9, 216],
  [10, 240],
  [11, 264],
  [12, 288],
  [13, 312],
  [14, 336],
  [15, 360],
  [16, 384],
  [17, 408],
  [18, 432],
  [19, 456],
  [20, 533],
  [21, 556],
  [22, 579],
  [23, 602],
  [24, 625],
  [25, 648],
  [26, 671],
  [27, 694],
  [28, 717],
  [29, 740],
  [30, 763],
  [31, 786],
  [32, 809],
  [33, 832],
  [34, 855],
  [35, 878],
  [36, 901],
  [37, 924],
  [38, 947],
  [39, 970],
  [40, 993],
  [41, 1016],
  [42, 1039],
  [43, 1062],
  [44, 1085],
  [45, 1108],
  [46, 1131],
  [47, 1154],
  [48, 1177],
  [49, 1200],
  [50, 1223],
  [51, 1246],
  [52, 1269],
  [53, 1292],
  [54, 1315],
  [55, 1338],
  [56, 1361],
  [57, 1384],
  [58, 1407],
  [59, 1430],
  [60, 2253],
]);

const legAngleMap = new Map<number, number>([
  [0, 0],
  [1, 38],
  [2, 76],
  [3, 114],
  [4, 152],
  [5, 190],
  [6, 222],
  [7, 254],
  [8, 286],
  [9, 318],
  [10, 350],
  [11, 404],
  [12, 458],
  [13, 512],
  [14, 566],
  [15, 540],
  [16, 594],
  [17, 648],
  [18, 702],
  [19, 756],
  [20, 740],
  [21, 784],
  [22, 828],
  [23, 872],
  [24, 916],
  [25, 960],
  [26, 1004],
  [27, 1048],
  [28, 1092],
  [29, 1136],
  [30, 1180],
  [31, 1224],
  [32, 1268],
  [33, 1312],
  [34, 1356],
  [35, 1400],
  [36, 1444],
  [37, 1488],
  [38, 1532],
  [39, 1576],
  [40, 1620],
  [41, 1664],
  [42, 1708],
  [43, 1752],
  [44, 1796],
  [45, 1806],
]);

// --- Ticks-to-Angle Conversion ---
function ticksToAngle(ticks: number, map: Map<number, number>): number {
  let closestAngle = 0;
  let smallestDiff = Infinity;

  for (const [angle, mapTicks] of map.entries()) {
    const diff = Math.abs(ticks - mapTicks);
    if (diff < smallestDiff) {
      smallestDiff = diff;
      closestAngle = angle;
    }
  }
  return closestAngle;
}

function ticksToTorsoAngle(ticks: number): number {
  return ticksToAngle(ticks, torsoAngleMap);
}

function ticksToLegAngle(ticks: number): number {
  return ticksToAngle(ticks, legAngleMap);
}

// --- Command Generation ---
function calculateChecksum(payload: Uint8Array): Uint8Array {
  const sum = payload.reduce((acc, byte) => acc + byte, 0);
  const checksum = new Uint8Array(2);
  const view = new DataView(checksum.buffer);
  view.setUint16(0, sum, true);
  return checksum;
}

function buildPacketWithChecksum(payload: Uint8Array): Uint8Array {
  const checksum = calculateChecksum(payload);
  const packet = new Uint8Array(payload.length + checksum.length);
  packet.set(payload, 0);
  packet.set(checksum, payload.length);
  return packet;
}

function createSetAngleCommand(
  motor: 'torso' | 'leg',
  angle: number,
  feedRate: number,
): Uint8Array {
  const payload = new Uint8Array(18).fill(0);
  const view = new DataView(payload.buffer);
  view.setUint32(0, 0xffffffff, false);
  view.setUint8(4, 0x01);
  view.setUint8(5, 0x00);
  view.setUint8(6, 0x21);
  view.setUint8(7, 0x14);
  view.setUint8(8, feedRate);

  if (motor === 'torso') {
    view.setUint8(9, 0x06);
    const ticks = torsoAngleMap.get(angle);
    if (ticks === undefined)
      throw new Error(`Invalid angle ${angle} for torso.`);
    view.setUint16(10, ticks, true);
  } else if (motor === 'leg') {
    view.setUint8(9, 0x05);
    const ticks = legAngleMap.get(angle);
    if (ticks === undefined) throw new Error(`Invalid angle ${angle} for leg.`);
    view.setUint16(10, ticks, true);
  }
  return buildPacketWithChecksum(payload);
}

function createStopCommand(): Uint8Array {
  const payload = new Uint8Array([255, 255, 255, 255, 5, 0, 0, 0, 0, 215, 0]);
  return buildPacketWithChecksum(payload);
}

interface BasePosition {
  head: number;
  feet: number;
  feedRate: number;
}

export class TriMixBaseControl {
  private lastPosition = { head: -1, feet: -1 };
  private movementTimeout: NodeJS.Timeout | null = null;
  private isConnected = false;
  private notifyCharacteristicPath: string | null = null;
  private writeCharacteristicPath: string | null = null;
  private baseAddress: string | null = null;
  private baseConfig: BaseConfiguration | null = null;
  private bleProcess: BleProcess | null = null;
  private inGattMenu = false;
  private notificationBuffer: number[] = [];
  private _isConfigured = false;
  private initializationAttempts = 0;
  private maxInitializationAttempts = 3;

  // An optional BleProcess is used instead of spawning bluetoothctl.
  constructor(bleProcess?: BleProcess) {
    if (!bleProcess) {
      // Fail server startup synchronously if bluetoothctl is unavailable.
      assertBluetoothCtlAvailable();
    }
    this.initialize(bleProcess).then();
  }

  /**
   * Load configuration and start the BLE management process.
   * An optional BleProcess is used instead of spawning bluetoothctl.
   */
  async initialize(bleProcess?: BleProcess): Promise<void> {
    if (bleProcess) {
      this.bleProcess = bleProcess;
    }
    const configLoaded = await this.loadConfiguration();
    if (!configLoaded) {
      this.initializationAttempts++;

      if (this.initializationAttempts <= this.maxInitializationAttempts) {
        logger.warn(
          `Failed to load base configuration. Attempt ${this.initializationAttempts}/${this.maxInitializationAttempts}. Retrying in 30s...`,
        );
        setTimeout(() => this.initialize(), 30000);
        return;
      } else {
        logger.info('Base configuration file not found after maximum attempts. Base control will be disabled.');
        this._isConfigured = false;
        this.updateMemoryDBStatus();
        return;
      }
    }

    this._isConfigured = true;
    this.updateMemoryDBStatus();
    this.startBleProcess();
  }

  /**
   * Load base configuration from file.
   */
  private async loadConfiguration(): Promise<boolean> {
    try {
      const configData = await readFile(BASE_CONFIG_PATH, 'utf-8');
      this.baseConfig = JSON.parse(configData) as BaseConfiguration;
      this.baseAddress = this.baseConfig.Address;
      const macForPath = this.baseAddress.replace(/:/g, '_');
      this.notifyCharacteristicPath = `/org/bluez/hci0/dev_${macForPath}/service0008/char0009`;
      this.writeCharacteristicPath = `/org/bluez/hci0/dev_${macForPath}/service0008/char000f`;
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Updates the memory database with the current base configuration status.
   */
  private updateMemoryDBStatus(): void {
    if (!memoryDB.data) return;

    if (!memoryDB.data.baseStatus) {
      memoryDB.data.baseStatus = {
        head: 0,
        feet: 0,
        isMoving: false,
        lastUpdate: new Date().toISOString(),
        isConfigured: this._isConfigured,
      };
    } else {
      memoryDB.data.baseStatus.isConfigured = this._isConfigured;
      memoryDB.data.baseStatus.lastUpdate = new Date().toISOString();
    }
    void memoryDB.write();
  }

  /**
   * Manages the bluetoothctl process, spawning one only when none was provided.
   */
  private startBleProcess(): void {
    if (!this.bleProcess) {
      logger.info('Starting bluetoothctl process...');
      this.bleProcess = spawnBluetoothCtl();
    }

    this.bleProcess.stdout?.on('data', (data: Buffer) => {
      this.handleBleOutput(data.toString());
    });

    this.bleProcess.stderr?.on('data', (data: Buffer) => {
      logger.error(`bluetoothctl stderr: ${data.toString()}`);
    });

    this.bleProcess.on('close', (code) => {
      logger.warn(
        `bluetoothctl process exited with code ${code}. Restarting in 5s.`,
      );
      this.bleProcess = null;
      this.isConnected = false;
      this.inGattMenu = false;
      setTimeout(() => this.startBleProcess(), 5000);
    });

    // Check if already connected before attempting new connection
    this.sendCommandToProcess(`info ${this.baseAddress}`);
    // Initial connection command
    this.sendCommandToProcess(`connect ${this.baseAddress}`);
  }

  /**
   * Handles raw output from bluetoothctl, extracts hex, and adds to buffer.
   */
  private handleBleOutput(output: string): void {
    // Handle pairing requests
    if (
      output.includes('Request passkey') ||
        output.includes('Enter passkey')
    ) {
      logger.info('Pairing request detected, sending PIN 123456');
      this.sendCommandToProcess('123456');
    }

    if (
      output.includes('[agent] Confirm passkey') &&
        output.includes('123456')
    ) {
      logger.info('Confirming passkey 123456');
      this.sendCommandToProcess('yes');
    }

    // Handle info command response to check existing connection
    if (
      this.baseAddress &&
        output.includes('Connected: yes') &&
        output.includes(this.baseAddress)
    ) {
      if (!this.isConnected) {
        this.isConnected = true;
        logger.info(
          'Device already connected. Trusting device and enabling notifications...',
        );
        this.trustAndEnableNotifications();
      }
    }

    // Enhanced connection detection
    if (
      !this.isConnected &&
        (output.includes('Connection successful') ||
            output.includes('Already connected') ||
            output.includes('Device connected') ||
            (output.includes('Menu gatt:') &&
                this.baseAddress &&
                output.includes(this.baseAddress)))
    ) {
      this.isConnected = true;
      logger.info(
        'Base connected. Trusting device and enabling notifications...',
      );
      this.trustAndEnableNotifications();
    }

    // Handle disconnection
    if (
      this.isConnected &&
        (output.includes('Disconnected') ||
            output.includes('Connection lost') ||
            output.includes('Device disconnected'))
    ) {
      this.isConnected = false;
      this.inGattMenu = false;
      logger.warn('Base disconnected. Will attempt to reconnect...');
    }

    if (output.includes('Menu gatt:')) {
      this.inGattMenu = true;
    }

    // Process each line separately to extract hex data
    const lines = output.split('\n');
    for (const line of lines) {
      // Strip ANSI escape codes and other control characters from the line
      const cleanLine = line
      // eslint-disable-next-line no-control-regex -- bluetoothctl output contains terminal control codes on purpose
        .replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '') // Remove ANSI escape sequences
      // eslint-disable-next-line no-control-regex -- bluetoothctl output contains terminal control codes on purpose
        .replace(/\u0001\u001b\[.*?\u0001\u001b\[.*?\u0002/g, '') // Remove specific color codes
      // eslint-disable-next-line no-control-regex -- bluetoothctl output contains terminal control codes on purpose
        .replace(/\u0001.*?\u0002/g, '') // Remove other control sequences
        .replace(/\r/g, '') // Remove carriage returns
        .replace(/\[[^\]]*]/g, ''); // Remove any remaining bracket sequences

      // Extract hex pairs only from notification data lines that contain hex data
      // Allow for various prefixes (# + spaces, just spaces, etc.)
      if (cleanLine.match(/^[#\s]*[0-9a-fA-F]{2}( [0-9a-fA-F]{2})*\s+.*$/)) {
        const hexPairs = cleanLine.match(/[0-9a-fA-F]{2}/g);
        if (hexPairs) {
          const newBytes = hexPairs.map((hexPair) => parseInt(hexPair, 16));
          this.notificationBuffer.push(...newBytes);
          this.processNotificationBuffer();
        }
      }
    }
  }

  /**
   * Processes the byte buffer to find and parse complete packets.
   */
  private processNotificationBuffer(): void {
    // A complete packet is 20 bytes long.
    while (this.notificationBuffer.length >= 20) {
      // Find the start of a packet (0xff ff ff ff)
      const startIndex = this.notificationBuffer.findIndex(
        (_byte, index) =>
          this.notificationBuffer[index] === 0xff &&
              this.notificationBuffer[index + 1] === 0xff &&
              this.notificationBuffer[index + 2] === 0xff &&
              this.notificationBuffer[index + 3] === 0xff,
      );

      if (startIndex === -1) {
        // No header found, clear buffer to avoid infinite loop on bad data
        this.notificationBuffer = [];
        return;
      }

      // Discard any data before the packet header
      if (startIndex > 0) {
        this.notificationBuffer.splice(0, startIndex);
      }

      // Check if we have a full packet after finding the header
      if (this.notificationBuffer.length < 20) {
        return;
      }

      const packet = new Uint8Array(this.notificationBuffer.slice(0, 20));
      const payload = packet.slice(0, 18);
      const view = new DataView(packet.buffer);
      const receivedChecksum = view.getUint16(18, true); // little-endian

      const calculatedSum = payload.reduce((acc, byte) => acc + byte, 0);
      const calculatedChecksum = calculatedSum & 0xffff; // Keep only lower 16 bits

      if (calculatedChecksum === receivedChecksum) {
        // We have a valid packet
        this.parseNotification(packet);
        // Remove the processed packet from the buffer
        this.notificationBuffer.splice(0, 20);
      } else {
        // Checksum is invalid. Clear the entire buffer and start fresh
        this.notificationBuffer = [];
      }
    }
  }

  /**
   * Trusts the device and then enables notifications.
   */
  private trustAndEnableNotifications(): void {
    // First trust the device
    this.sendCommandToProcess(`trust ${this.baseAddress}`);
    // Then enable notifications
    this.enableNotificationsViaProcess();
  }

  /**
   * Sends commands to enable notifications via the persistent process.
   */
  private enableNotificationsViaProcess(): void {
    this.sendCommandToProcess('menu gatt');
    this.sendCommandToProcess(
      `select-attribute ${this.notifyCharacteristicPath}`,
    );
    this.sendCommandToProcess('notify on');
  }

  /**
   * Decodes a validated notification packet and updates the database.
   */
  private parseNotification(packet: Uint8Array): void {
    const view = new DataView(packet.buffer);
    const packetType = view.getUint8(6);

    if (!memoryDB.data) return;

    if (packetType === 0x22) {
      // Position State Packet
      const leftTorsoTicks = view.getUint16(11, true);
      const rightTorsoTicks = view.getUint16(15, true);
      const leftLegTicks = view.getUint16(9, true);
      const rightLegTicks = view.getUint16(13, true);

      const avgTorsoTicks = Math.round((leftTorsoTicks + rightTorsoTicks) / 2);
      const avgLegTicks = Math.round((leftLegTicks + rightLegTicks) / 2);

      const headAngle = ticksToTorsoAngle(avgTorsoTicks);
      const feetAngle = ticksToLegAngle(avgLegTicks);

      // Detect movement by comparing with last known position
      const positionChanged =
          this.lastPosition.head !== headAngle ||
          this.lastPosition.feet !== feetAngle;

      if (positionChanged) {
        // Position changed - base is moving
        this.lastPosition = { head: headAngle, feet: feetAngle };

        // Clear any existing timeout
        if (this.movementTimeout) {
          clearTimeout(this.movementTimeout);
        }

        // Set timeout to detect when movement stops (no position updates for 3 seconds)
        this.movementTimeout = setTimeout(() => {
          if (memoryDB.data?.baseStatus) {
            memoryDB.data.baseStatus.isMoving = false;
            memoryDB.data.baseStatus.lastUpdate = new Date().toISOString();
            void memoryDB.write();
          }
        }, 3000);
      }

      if (!memoryDB.data.baseStatus) {
        memoryDB.data.baseStatus = {
          head: headAngle,
          feet: feetAngle,
          isMoving: positionChanged,
          lastUpdate: new Date().toISOString(),
          isConfigured: true,
        };
      } else {
        memoryDB.data.baseStatus.head = headAngle;
        memoryDB.data.baseStatus.feet = feetAngle;
        memoryDB.data.baseStatus.isMoving =
            positionChanged || memoryDB.data.baseStatus.isMoving;
        memoryDB.data.baseStatus.lastUpdate = new Date().toISOString();
      }
      void memoryDB.write();
    }
  }

  /**
   * Writes a command to the stdin of the bluetoothctl process.
   */
  private sendCommandToProcess(command: string): void {
    if (!this.bleProcess) {
      logger.error('Cannot send command, bluetoothctl process is not running.');
      return;
    }
    logger.info(`> ${command}`);
    this.bleProcess.stdin?.write(`${command}\n`);
  }

  /**
   * Sends a command payload to the base.
   */
  private async sendPayload(payload: Uint8Array): Promise<void> {
    if (!this.isConnected) throw new Error('Not connected to base');
    if (!this.writeCharacteristicPath)
      throw new Error('Write characteristic path is not set.');

    const hexBytes = Array.from(payload)
      .map((byte) => `0x${byte.toString(16).padStart(2, '0')}`)
      .join(' ');

    logger.info('Sending command payload:', hexBytes);
    if (!this.inGattMenu) {
      this.sendCommandToProcess('menu gatt');
    }
    this.sendCommandToProcess(
      `select-attribute ${this.writeCharacteristicPath}`,
    );
    this.sendCommandToProcess(`write "${hexBytes}"`);
    // Return to listening on the notification characteristic
    this.sendCommandToProcess(
      `select-attribute ${this.notifyCharacteristicPath}`,
    );
  }

  async isConfigured(): Promise<boolean> {
    if (process.env.ENV === 'local') return true;
    return this._isConfigured;
  }

  async setPosition(position: BasePosition): Promise<void> {
    if (!this._isConfigured) {
      throw new Error('Base is not configured');
    }

    logger.info('Setting base position:', position);
    try {
      const torsoAngle = this.getClosestAngle(position.head, torsoAngleMap);
      const legAngle = this.getClosestAngle(position.feet, legAngleMap);

      const torsoCommand = createSetAngleCommand(
        'torso',
        torsoAngle,
        position.feedRate,
      );
      await this.sendPayload(torsoCommand);
      await new Promise((resolve) => setTimeout(resolve, 500));
      const legCommand = createSetAngleCommand(
        'leg',
        legAngle,
        position.feedRate,
      );
      await this.sendPayload(legCommand);
    } catch (error) {
      logger.error(`Failed to set position: ${error}`);
      throw error;
    }
  }

  private getClosestAngle(angle: number, map: Map<number, number>): number {
    const angles = Array.from(map.keys()).sort((a, b) => a - b);
    return angles.reduce((prev, curr) =>
      Math.abs(curr - angle) < Math.abs(prev - angle) ? curr : prev,
    );
  }

  async stop(): Promise<void> {
    if (!this._isConfigured) {
      throw new Error('Base is not configured');
    }

    logger.info('Stopping all base movement');
    const command = createStopCommand();
    await this.sendPayload(command);
  }
}

// Single controller instance, created explicitly at startup rather than as an import side effect.
let trimixBaseInstance: TriMixBaseControl | null = null;

/**
 * Create the base controller once and start its BLE connection.
 * An optional BleProcess (e.g. a dummy in tests) is used instead of spawning bluetoothctl.
 * Call during server startup, before routes that depend on it are used.
 */
export function initTrimixBase(bleProcess?: BleProcess): TriMixBaseControl {
  if (!trimixBaseInstance) {
    trimixBaseInstance = new TriMixBaseControl(bleProcess);
  }
  return trimixBaseInstance;
}

/**
 * Return the running base controller. Throws if initTrimixBase() has not been called.
 */
export function getTrimixBase(): TriMixBaseControl {
  if (!trimixBaseInstance) {
    throw new Error('Base control has not been initialized');
  }
  return trimixBaseInstance;
}
