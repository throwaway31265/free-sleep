import { execFile } from 'child_process';
import { readFile } from 'fs/promises';
import logger from '../logger.js';

export let WIFI_SIGNAL_STRENGTH = 0;

// Fallback for kernels without /proc/net/wireless (uses --rescan no to avoid active Wi-Fi scans).
function readSignalFromNmcli(): Promise<number> {
  return new Promise((resolve) => {
    execFile(
      'nmcli',
      ['-t', '-f', 'ACTIVE,SSID,SIGNAL', 'dev', 'wifi', 'list', '--rescan', 'no'],
      { timeout: 2000 },
      (error, stdout) => {
        if (error) {
          logger.debug(`Unable to read Wi-Fi signal via nmcli: ${error.message.trim()}`);
          return resolve(0);
        }
        const activeLine = stdout
          .split('\n')
          .find((line) => line.startsWith('yes:'));
        if (!activeLine) return resolve(0);
        const parts = activeLine.split(':');
        resolve(Number(parts[2]) || 0);
      },
    );
  });
}

// Reads the active wireless interface RSSI from /proc/net/wireless without triggering nmcli scans.
export async function loadWifiSignalStrength(): Promise<number> {
  try {
    const content = await readFile('/proc/net/wireless', 'utf8');
    const lines = content.split('\n');
    const wlanLine =
      lines.find((line) => /^\s*wlan\d+:/.test(line)) ||
      lines.slice(2).find((line) => line.includes(':'));

    if (!wlanLine) {
      WIFI_SIGNAL_STRENGTH = 0;
      return 0;
    }

    const afterColon = wlanLine.split(':')[1]?.trim() || '';
    const columns = afterColon.split(/\s+/);
    // /proc/net/wireless columns after interface name: [status, link, level, noise, ...]
    const levelRaw = parseFloat(columns[2] ?? '');
    if (Number.isNaN(levelRaw)) {
      WIFI_SIGNAL_STRENGTH = 0;
      return 0;
    }

    // Drivers typically report dBm as negative (e.g. -70.); map [-100, -40] dBm -> [0, 100]
    const signal = levelRaw < 0
      ? Math.round(Math.min(100, Math.max(0, ((levelRaw + 100) * 100) / 60)))
      : Math.round(Math.min(100, Math.max(0, levelRaw)));

    WIFI_SIGNAL_STRENGTH = signal;
    return WIFI_SIGNAL_STRENGTH;
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
      WIFI_SIGNAL_STRENGTH = await readSignalFromNmcli();
      return WIFI_SIGNAL_STRENGTH;
    }
    logger.debug(`Unable to read /proc/net/wireless: ${String(error)}`);
    WIFI_SIGNAL_STRENGTH = 0;
    return 0;
  }
}
