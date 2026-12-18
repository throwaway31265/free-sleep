// Run with Node 24: node --test tests/emmcHealth.test.mjs
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadEmmcHealth } from '../server/src/system/emmcHealth.ts';

async function createDevice(testContext, lifetime, preEol) {
  const devicePath = await mkdtemp(join(tmpdir(), 'free-sleep-emmc-'));
  testContext.after(() => rm(devicePath, { recursive: true, force: true }));
  if (lifetime !== undefined) {
    await writeFile(join(devicePath, 'life_time'), lifetime);
  }
  if (preEol !== undefined) {
    await writeFile(join(devicePath, 'pre_eol_info'), preEol);
  }
  return devicePath;
}

test('the Pod example reports healthy storage with both raw lifetime readings', async testContext => {
  const devicePath = await createDevice(testContext, '0x01 0x01\n', '0x01\n');
  const health = await loadEmmcHealth(devicePath);
  assert.equal(health.name, 'eMMC wear');
  assert.equal(health.status, 'healthy');
  assert.match(health.description, /Type A: 0–10% lifetime used \(0x01\)/);
  assert.match(health.description, /Type B: 0–10% lifetime used \(0x01\)/);
  assert.match(health.description, /Pre end-of-life: Normal .*\(0x01\)/);
  assert.equal(health.message, '');
});

test('lifetime codes decode as endurance used in ten percent ranges', async testContext => {
  for (let code = 1; code <= 10; code++) {
    const rawValue = `0x${code.toString(16).padStart(2, '0')}`;
    const devicePath = await createDevice(testContext, ` ${rawValue.toUpperCase()}\t0x00 \n`, '0x01');
    const health = await loadEmmcHealth(devicePath);
    assert.equal(health.status, 'healthy');
    assert.ok(health.description.includes(`Type A: ${(code - 1) * 10}–${code * 10}% lifetime used (${rawValue})`));
    assert.ok(health.description.includes('Type B: Not reported (0x00)'));
  }
});

test('reserve block warnings and urgent readings are reflected in health status', async testContext => {
  for (const [preEol, status, label] of [
    ['0x02', 'warning', 'Warning (80% of reserve blocks used) (0x02)'],
    ['0x03', 'failed', 'Urgent (90% of reserve blocks used) (0x03)'],
  ]) {
    const devicePath = await createDevice(testContext, '0x01 0x01', preEol);
    const health = await loadEmmcHealth(devicePath);
    assert.equal(health.status, status);
    assert.ok(health.description.includes(`Pre end-of-life: ${label}`));
  }
});

test('either lifetime estimate exceeding its limit overrides normal and warning pre-EOL', async testContext => {
  for (const [lifetime, preEol] of [
    ['0x0b 0x01', '0x01'],
    ['0x01 0x0B', '0x02'],
    ['0x0b 0x00', undefined],
  ]) {
    const devicePath = await createDevice(testContext, lifetime, preEol);
    const health = await loadEmmcHealth(devicePath);
    assert.equal(health.status, 'failed');
    assert.ok(health.description.includes('Estimated lifetime exceeded (0x0b)'));
  }
});

test('missing sysfs attributes report unavailable without failing diagnostics', async testContext => {
  const devicePath = await createDevice(testContext);
  const health = await loadEmmcHealth(join(devicePath, 'missing-device'));
  assert.equal(health.status, 'unavailable');
  assert.match(health.description, /Type A: Unavailable/);
  assert.match(health.description, /Type B: Unavailable/);
  assert.match(health.description, /Pre end-of-life: Unavailable/);
});

test('partial readings preserve the available information and warnings', async testContext => {
  const lifetimeOnly = await createDevice(testContext, '0x03 0x04');
  const lifetimeHealth = await loadEmmcHealth(lifetimeOnly);
  assert.equal(lifetimeHealth.status, 'unavailable');
  assert.match(lifetimeHealth.description, /Type A: 20–30% lifetime used/);
  assert.match(lifetimeHealth.description, /Type B: 30–40% lifetime used/);
  assert.match(lifetimeHealth.description, /Pre end-of-life: Unavailable/);

  const preEolOnly = await createDevice(testContext, undefined, '0x02');
  const preEolHealth = await loadEmmcHealth(preEolOnly);
  assert.equal(preEolHealth.status, 'warning');
  assert.match(preEolHealth.description, /Type A: Unavailable/);
  assert.match(preEolHealth.description, /Pre end-of-life: Warning/);
});

test('undefined and reserved register values never become healthy percentages', async testContext => {
  for (const [lifetime, preEol, expected] of [
    ['0x00 0x00', '0x00', 'Not reported (0x00)'],
    ['0x00 0x00', '0x01', 'Not reported (0x00)'],
    ['0x0c 0xff', '0x04', 'Unknown (reserved value) (0x0c)'],
  ]) {
    const devicePath = await createDevice(testContext, lifetime, preEol);
    const health = await loadEmmcHealth(devicePath);
    assert.equal(health.status, 'unavailable');
    assert.ok(health.description.includes(`Type A: ${expected}`));
    assert.ok(!health.description.includes('% lifetime used'));
  }
});

test('malformed and unreadable attributes do not suppress valid warnings', async testContext => {
  for (const lifetime of ['', '0x01', '0x01 0x01 extra', '0x01 nope', '0x01 0x100']) {
    const devicePath = await createDevice(testContext, lifetime, '0x02');
    const health = await loadEmmcHealth(devicePath);
    assert.equal(health.status, 'warning');
    assert.match(health.description, /Type A: Unavailable/);
  }

  const devicePath = await createDevice(testContext, undefined, '0x03');
  await mkdir(join(devicePath, 'life_time'));
  const health = await loadEmmcHealth(devicePath);
  assert.equal(health.status, 'failed');
  assert.match(health.description, /Type A: Unavailable/);

  const malformedPreEol = await createDevice(testContext, '0x01 0x01', '0x01 extra');
  const partialHealth = await loadEmmcHealth(malformedPreEol);
  assert.equal(partialHealth.status, 'unavailable');
  assert.match(partialHealth.description, /Type A: 0–10% lifetime used/);
  assert.match(partialHealth.description, /Pre end-of-life: Unavailable/);
});
