// Run with: npm test (sets FRANKEN_DUMMY=true, ENV=local, DATA_FOLDER=./test-data/)
import { strict as assert } from 'node:assert';
import type { AddressInfo } from 'net';
import express from 'express';
import { FrankenServer } from '../../src/8sleep/frankenServer.js';
import {
    clearDummyFrankenMessages,
    getDummyFrankenMessages,
    startDummyFrankenDevice,
    useIsolatedSockPath
} from '../helpers/dummyFranken.js';
import executeRouter from '../../src/routes/execute/execute.js';
import logger from "../../src/logger.js";
import config from "../../src/config.js";

let server: ReturnType<express.Application['listen']>;
let baseUrl: string;
let originalDacSockPath: string;

before(async () => {
    originalDacSockPath = config.dacSockPath;
    const app = express();
    app.use(express.json());
    app.use('/api/', executeRouter);
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const {port} = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}/api/execute`;
});
beforeEach(async () => {
    const sockPath = useIsolatedSockPath();
    config.dacSockPath = sockPath;
    const frankenServer = await FrankenServer.init(sockPath);
    startDummyFrankenDevice(sockPath);
    await frankenServer.waitForFrankenFirmwareConnection();
    logger.debug('Franken instance has connected to dummy FrankenDevice');
});
afterEach(async () => {
    clearDummyFrankenMessages();
    config.dacSockPath = originalDacSockPath;
    await FrankenServer.disconnect();
});

after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

const postExecute = (body: unknown) => fetch(baseUrl, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
});
describe('execute API', () => {
    it('writes valid command to the socket and returns success', async () => {
        const response = await postExecute({command: 'SET_TEMP', arg: '-20'});

        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
            success: true,
            message: "Command 'SET_TEMP' executed successfully.",
        });
        assert.deepEqual(getDummyFrankenMessages(), ['1\n-20']);
    });

    it('uses "empty" as default argument when none provided', async () => {
        const response = await postExecute({command: 'ALARM_CLEAR'});

        assert.equal(response.status, 200);
        assert.deepEqual(getDummyFrankenMessages(), ['16\nempty']);
    });

    it('rejects unknown command with 400 and does not write to socket', async () => {
        const response = await postExecute({command: 'NOT_A_COMMAND', arg: '1'});

        assert.equal(response.status, 400);
        assert.equal(await response.text(), 'Invalid command');
        assert.deepEqual(getDummyFrankenMessages(), []);
    })
});
