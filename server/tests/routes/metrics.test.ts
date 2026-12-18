// Run with: npm test
// Seeds the test database directly through Prisma, then checks what each metrics route returns.
import { strict as assert } from 'node:assert';
import moment from 'moment-timezone';
import { startTestApi, TestApi, postJson } from './testApi.js';
import { prisma } from '../../src/db/prisma.js';

let api: TestApi;
before(async () => { api = await startTestApi(); });
after(async () => {
  await prisma.movement.deleteMany();
  await prisma.vitals.deleteMany();
  await prisma.sleep_records.deleteMany();
  await prisma.$disconnect();
  await api.close();
});

const clearMetrics = async () => {
  await prisma.movement.deleteMany();
  await prisma.vitals.deleteMany();
  await prisma.sleep_records.deleteMany();
};
beforeEach(clearMetrics);

const getJson = async (path: string) => {
  const response = await fetch(`${api.baseUrl}${path}`);
  return { status: response.status, body: await response.json() as unknown };
};

describe('Metrics API', () => {
  describe('movement', () => {
    it('GET /api/metrics/movement returns records ordered by time', async () => {
      await prisma.movement.createMany({
        data: [
          { side: 'left', timestamp: 2000, total_movement: 5 },
          { side: 'left', timestamp: 1000, total_movement: 3 },
        ],
      });

      const { status, body } = await getJson('/metrics/movement?side=left');

      assert.equal(status, 200);
      const records = body as { timestamp: unknown; total_movement: number }[];
      assert.deepEqual(records.map((r) => r.total_movement), [3, 5]);
    });

    it('GET /api/metrics/movement filters by side', async () => {
      await prisma.movement.createMany({
        data: [
          { side: 'left', timestamp: 1000, total_movement: 1 },
          { side: 'right', timestamp: 1000, total_movement: 9 },
        ],
      });

      const { body } = await getJson('/metrics/movement?side=right');

      assert.deepEqual((body as { total_movement: number }[]).map((r) => r.total_movement), [9]);
    });

    it('GET /api/metrics/movement filters by start time', async () => {
      await prisma.movement.createMany({
        data: [
          { side: 'left', timestamp: 1000, total_movement: 1 },
          { side: 'left', timestamp: 2000, total_movement: 2 },
        ],
      });
      const startTime = moment.unix(1500).toISOString();

      const { body } = await getJson(`/metrics/movement?side=left&startTime=${encodeURIComponent(startTime)}`);

      assert.deepEqual((body as { total_movement: number }[]).map((r) => r.total_movement), [2]);
    });
  });

  describe('sleep', () => {
    const seedSleep = (side: string, enteredBedAt: number, leftBedAt: number) => prisma.sleep_records.create({
      data: {
        side,
        entered_bed_at: enteredBedAt,
        left_bed_at: leftBedAt,
        sleep_period_seconds: leftBedAt - enteredBedAt,
        times_exited_bed: 0,
        present_intervals: '[]',
        not_present_intervals: '[]',
      },
    });

    it('GET /api/metrics/sleep returns the records for one side', async () => {
      await seedSleep('left', 1000, 5000);
      await seedSleep('right', 1000, 5000);

      const { status, body } = await getJson('/metrics/sleep?side=left');

      assert.equal(status, 200);
      assert.equal((body as { side: string }[]).length, 1);
      assert.equal((body as { side: string }[])[0].side, 'left');
    });

    it('PUT /api/metrics/sleep/:id saves a changed field and returns the record', async () => {
      const record = await seedSleep('left', 1000, 5000);

      const response = await fetch(`${api.baseUrl}/metrics/sleep/${record.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ times_exited_bed: 4 }),
      });

      assert.equal(response.status, 200);
      assert.equal(((await response.json()) as { times_exited_bed: number }).times_exited_bed, 4);
      const stored = await prisma.sleep_records.findUniqueOrThrow({ where: { id: record.id } });
      assert.equal(stored.times_exited_bed, 4);
    });

    it('PUT /api/metrics/sleep/:id rejects a non-numeric id', async () => {
      const response = await fetch(`${api.baseUrl}/metrics/sleep/abc`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ times_exited_bed: 4 }),
      });

      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { error: 'Invalid ID' });
    });

    it('PUT /api/metrics/sleep/:id returns 404 for a record that does not exist', async () => {
      const response = await fetch(`${api.baseUrl}/metrics/sleep/999999`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ times_exited_bed: 4 }),
      });

      assert.equal(response.status, 404);
    });

    it('PUT /api/metrics/sleep/:id rejects a body with a wrong field type', async () => {
      const record = await seedSleep('left', 1000, 5000);

      const response = await fetch(`${api.baseUrl}/metrics/sleep/${record.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ times_exited_bed: 'many' }),
      });

      assert.equal(response.status, 400);
    });

    it('DELETE /api/metrics/sleep/:id removes the record and returns 204', async () => {
      const record = await seedSleep('left', 1000, 5000);

      const response = await fetch(`${api.baseUrl}/metrics/sleep/${record.id}`, { method: 'DELETE' });

      assert.equal(response.status, 204);
      assert.equal(await prisma.sleep_records.count({ where: { id: record.id } }), 0);
    });
  });

  describe('vitals', () => {
    it('GET /api/metrics/vitals returns the records for one side', async () => {
      await prisma.vitals.createMany({
        data: [
          { side: 'left', timestamp: 1000, heart_rate: 55, hrv: 60, breathing_rate: 12 },
          { side: 'right', timestamp: 1000, heart_rate: 99, hrv: 60, breathing_rate: 12 },
        ],
      });

      const { status, body } = await getJson('/metrics/vitals?side=left');

      assert.equal(status, 200);
      const records = body as { side: string; heart_rate: number }[];
      assert.equal(records.length, 1);
      assert.equal(records[0].heart_rate, 55);
    });

    it('GET /api/metrics/vitals/summary reports min, max and average heart rate', async () => {
      await prisma.vitals.createMany({
        data: [
          { side: 'left', timestamp: 1000, heart_rate: 50, hrv: 60, breathing_rate: 12 },
          { side: 'left', timestamp: 2000, heart_rate: 60, hrv: 60, breathing_rate: 12 },
          { side: 'left', timestamp: 3000, heart_rate: 70, hrv: 60, breathing_rate: 12 },
        ],
      });

      const { status, body } = await getJson('/metrics/vitals/summary?side=left');

      assert.equal(status, 200);
      assert.deepEqual(body, {
        avgHeartRate: 60,
        minHeartRate: 50,
        maxHeartRate: 70,
        avgHRV: 60,
        avgBreathingRate: 12,
      });
    });

    it('GET /api/metrics/vitals/summary ignores breathing and HRV values outside the valid range', async () => {
      await prisma.vitals.createMany({
        data: [
          { side: 'left', timestamp: 1000, heart_rate: 60, hrv: 0, breathing_rate: 0 },
          { side: 'left', timestamp: 2000, heart_rate: 60, hrv: 60, breathing_rate: 14 },
        ],
      });

      const { body } = await getJson('/metrics/vitals/summary?side=left');

      const summary = body as { avgHRV: number; avgBreathingRate: number };
      assert.equal(summary.avgHRV, 60, 'the zero HRV row is excluded');
      assert.equal(summary.avgBreathingRate, 14, 'the zero breathing row is excluded');
    });
  });
});