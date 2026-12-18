
!function(){try{var e="undefined"!=typeof window?window:"undefined"!=typeof global?global:"undefined"!=typeof globalThis?globalThis:"undefined"!=typeof self?self:{},n=(new e.Error).stack;n&&(e._sentryDebugIds=e._sentryDebugIds||{},e._sentryDebugIds[n]="b612833d-2a95-5a25-8ba8-3cddd5529609")}catch(e){}}();
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
async function readHealthValues(filePath, expectedCount) {
    try {
        const contents = await readFile(filePath, 'utf8');
        const values = contents.trim().split(/\s+/);
        if (values.length !== expectedCount || values.some(value => !/^0x[0-9a-f]{2}$/i.test(value))) {
            return [];
        }
        return values.map(value => Number.parseInt(value, 16));
    }
    catch {
        return [];
    }
}
function formatReading(value, description) {
    return value === undefined ? 'Unavailable' : `${description} (0x${value.toString(16).padStart(2, '0')})`;
}
// eMMC lifetime codes represent 10% ranges of endurance used, rather than remaining life.
function describeLifetime(value) {
    let description = 'Unknown (reserved value)';
    if (value === 0) {
        description = 'Not reported';
    }
    else if (value !== undefined && value >= 0x01 && value <= 0x0a) {
        description = `${(value - 1) * 10}–${value * 10}% lifetime used`;
    }
    else if (value === 0x0b) {
        description = 'Estimated lifetime exceeded';
    }
    return formatReading(value, description);
}
function describePreEol(value) {
    const descriptions = {
        0x00: 'Not reported',
        0x01: 'Normal (less than 80% of reserve blocks used)',
        0x02: 'Warning (80% of reserve blocks used)',
        0x03: 'Urgent (90% of reserve blocks used)',
    };
    return formatReading(value, descriptions[value ?? -1] ?? 'Unknown (reserved value)');
}
// Read each sysfs attribute independently so an unavailable reading does not hide the others.
export async function loadEmmcHealth(devicePath = '/sys/block/mmcblk0/device') {
    const [lifetime, preEolValues] = await Promise.all([
        readHealthValues(join(devicePath, 'life_time'), 2),
        readHealthValues(join(devicePath, 'pre_eol_info'), 1),
    ]);
    const preEol = preEolValues[0];
    let status = 'unavailable';
    if (preEol === 0x03 || lifetime.includes(0x0b)) {
        status = 'failed';
    }
    else if (preEol === 0x02) {
        status = 'warning';
    }
    else if (preEol === 0x01 && lifetime.some(value => value >= 0x01 && value <= 0x0a)) {
        status = 'healthy';
    }
    return {
        name: 'eMMC wear',
        status,
        description: [
            'Estimated storage lifetime used, reported in 10% ranges.',
            `Type A: ${describeLifetime(lifetime[0])}`,
            `Type B: ${describeLifetime(lifetime[1])}`,
            `Pre end-of-life: ${describePreEol(preEol)}`,
        ].join('\n'),
        message: '',
    };
}
//# sourceMappingURL=emmcHealth.js.map
//# debugId=b612833d-2a95-5a25-8ba8-3cddd5529609
