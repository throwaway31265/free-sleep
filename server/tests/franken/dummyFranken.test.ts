// Run with: npm test (sets FRANKEN_DUMMY=true, ENV=local, DATA_FOLDER=./test-data/)
// Each test gets its own dac.sock path, so the tests can run concurrently.
import { rmSync } from 'node:fs';
import * as path from 'node:path';
import { FrankenServer } from '../../src/8sleep/frankenServer.js';
import {
    getDummyFrankenMessages,
    isDummyFrankenEnabled,
    setDummyFrankenResponder,
    startDummyFrankenDevice,
    useIsolatedSockPath,
} from '../helpers/dummyFranken.js';
import { strict as assert } from 'node:assert';
import { expect } from "chai";


describe('Franken', () => {
    before((done) => {
        if (!isDummyFrankenEnabled()) {
            throw new Error('FRANKEN_DUMMY=true is required; run these tests with npm test');
        }
        done();
    });

    it('establishes connection to the Unix socket', async () => {
        const sockPath = useIsolatedSockPath();

        try {
            const frankenServer = await FrankenServer.init(sockPath);
            startDummyFrankenDevice(sockPath);
            const franken = await frankenServer.waitForFrankenFirmwareConnection()
            assert.strictEqual(franken.isClosed, false);
        } finally {
            await FrankenServer.disconnect(sockPath);
            rmSync(path.dirname(sockPath), {recursive: true, force: true});
        }
    });

    it('writes command number and argument to the socket', async () => {
        const sockPath = useIsolatedSockPath();
        try {
            const frankenServer = await FrankenServer.init(sockPath);
            startDummyFrankenDevice(sockPath);
            const franken = await frankenServer.waitForFrankenFirmwareConnection()
            await franken.callFunction('SET_TEMP', '-20');
            expect(getDummyFrankenMessages(sockPath)).to.deep.equal(['1\n-20']);
        } finally {
            await FrankenServer.disconnect(sockPath);
            rmSync(path.dirname(sockPath), {recursive: true, force: true});
        }
    });

    it('removes newline characters from argument before writing', async () => {
        const sockPath = useIsolatedSockPath();
        try {
            const frankenServer = await FrankenServer.init(sockPath);
            startDummyFrankenDevice(sockPath);
            const franken = await frankenServer.waitForFrankenFirmwareConnection();
            await franken.callFunction('SET_TEMP', '-2\n0');
            expect(getDummyFrankenMessages(sockPath)).to.deep.equal(['1\n-20']);
        } finally {
            await FrankenServer.disconnect(sockPath);
            rmSync(path.dirname(sockPath), {recursive: true, force: true});
        }
    });

    it('returns the canned response from the dummy device', async () => {
        const sockPath = useIsolatedSockPath();
        try {
            setDummyFrankenResponder((message) => `echo:${message}`, sockPath);
            const frankenServer = await FrankenServer.init(sockPath);
            startDummyFrankenDevice(sockPath);
            const franken = await frankenServer.waitForFrankenFirmwareConnection();
            const response = await franken.sendMessage('0');
            expect(response).to.equal('echo:0');
        } finally {
            await FrankenServer.disconnect(sockPath);
            rmSync(path.dirname(sockPath), {recursive: true, force: true});
        }
    });

    it('throws when init is called twice for the same socket path', async () => {
        const sockPath = useIsolatedSockPath();
        try {
            await FrankenServer.init(sockPath);
            let error: unknown;
            try {
                await FrankenServer.init(sockPath);
            } catch (thrown) {
                error = thrown;
            }
            assert.ok(error instanceof Error, 'expected init to throw');
            assert.strictEqual((error as Error).name, 'FrankenAlreadyInitializedError');
            assert.match((error as Error).message, new RegExp(sockPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
        } finally {
            await FrankenServer.disconnect(sockPath);
            rmSync(path.dirname(sockPath), {recursive: true, force: true});
        }
    });

    it('returns the same promise and Franken when called twice', async () => {
        const sockPath = useIsolatedSockPath();
        try {
            const frankenServer = await FrankenServer.init(sockPath);
            startDummyFrankenDevice(sockPath);
            const firstCall = frankenServer.waitForFrankenFirmwareConnection();
            const secondCall = frankenServer.waitForFrankenFirmwareConnection();
            expect(secondCall).to.equal(firstCall);

            const [firstFranken, secondFranken] = await Promise.all([firstCall, secondCall]);
            expect(secondFranken).to.equal(firstFranken);
            expect(frankenServer.waitForFrankenFirmwareConnection()).to.equal(firstCall);
        } finally {
            await FrankenServer.disconnect(sockPath);
            rmSync(path.dirname(sockPath), {recursive: true, force: true});
        }
    });

    it('can reconnect after being disconnected', async () => {
        const sockPath = useIsolatedSockPath();
        try {
            const frankenServer = await FrankenServer.init(sockPath);
            startDummyFrankenDevice(sockPath);
            await frankenServer.waitForFrankenFirmwareConnection();
            await FrankenServer.disconnect(sockPath);

            const reconnectedServer = await FrankenServer.init(sockPath);
            startDummyFrankenDevice(sockPath);
            const reconnectedFranken = await reconnectedServer.waitForFrankenFirmwareConnection();
            expect(reconnectedFranken.isClosed).to.equal(false);
            await reconnectedFranken.callFunction('ALARM_CLEAR', 'empty');
            expect(getDummyFrankenMessages(sockPath)).to.deep.equal(['16\nempty']);
        } finally {
            await FrankenServer.disconnect(sockPath);
            rmSync(path.dirname(sockPath), {recursive: true, force: true});
        }
    });
});
