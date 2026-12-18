import express from 'express';
import schedule from 'node-schedule';
import { Server } from 'http';
import logger from './logger.js';
import { FrankenServer } from './8sleep/frankenServer.js';
import { FrankenMonitor } from './8sleep/frankenMonitor.js';
import { startJobScheduler, stopJobScheduler } from './jobs/jobScheduler.js';


// Setup code
import setupMiddleware from './setup/middleware.js';
import registerRoutes from './setup/routes.js';
import config from './config.js';
import serverStatus from './serverStatus.js';
import { prisma } from './db/prisma.js';
import { loadWifiSignalStrength } from './8sleep/wifiSignalStrength.js';
import { initMemoryDB } from './db/memoryDB.js';
import { initSettingsDB } from './db/settings.js';
import { initSchedulesDB } from './db/schedules.js';
import { initServicesDB } from './db/services.js';
import { initTrimixBase } from './8sleep/trimixBaseControl.js';

const port = 3000;
const app = express();
let server: Server | undefined;
let frankenMonitor: FrankenMonitor | undefined;

async function disconnectPrisma() {
  try {
    logger.debug('Flushing SQLite');
    // Flush WAL into main DB and truncate WAL file (no-op if not in WAL mode)
    await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE)');
    logger.debug('Flushed SQLite');
  } catch (error) {
    logger.error('Error flushing SQLite');
    const message = error instanceof Error ? error.message : String(error);
    logger.error(message);
  }
  try {
    logger.debug('Disconnecting Prisma');
    await prisma.$disconnect();
    logger.debug('Disconnected Prisma');
  } catch (error) {
    logger.error('Error disconnecting from Prisma');
    const message = error instanceof Error ? error.message : String(error);
    logger.error(message);
  }
}


// Graceful Shutdown Function
async function gracefulShutdown(signal: string) {
  logger.debug(`\nReceived ${signal}. Initiating graceful shutdown...`);
  let finishedExiting = false;

  // Force shutdown after 10 seconds
  setTimeout(() => {
    if (finishedExiting) return;
    const error = new Error('Could not close connections in time. Forcing shutdown.');
    logger.error({ error });
    process.exit(1);
  }, 15_000);
  logger.debug('Stopping node-schedule');
  await schedule.gracefulShutdown();
  await stopJobScheduler();
  await disconnectPrisma();


  try {
    if (server) {
      // Stop accepting new connections
      server.close(() => {
        logger.debug('Closed out remaining HTTP connections.');
      });
    }

    if (!config.remoteDevMode) {
      frankenMonitor?.stop();
      await FrankenServer.disconnect();
      logger.debug('Successfully closed Franken components.');
    }
  } catch (err) {
    logger.error(`Error during shutdown: ${err}`);
  }

  finishedExiting = true;
  logger.debug('Exiting now...');
  process.exit(0);
}

// Initialize Franken on server startup
async function initFranken() {
  logger.info('Initializing Franken on startup...');
  serverStatus.status.franken.status = 'started';
  // Force creation of the Franken and FrankenServer so it’s ready before we listen
  await FrankenServer.init();

  serverStatus.status.franken.status = 'healthy';
  logger.info('Franken has been initialized successfully.');
}


const initFrankenMonitor = () => {
  logger.info('Starting franken monitor...');
  serverStatus.status.frankenMonitor.status = 'started';
  frankenMonitor = new FrankenMonitor();
  void frankenMonitor.start();
  logger.info('Frank monitor started!');
};


// Main startup function
async function startServer() {
  // In-memory state must be ready before routes and jobs can read it
  await initMemoryDB();
  // Settings must be loaded before routes and jobs read them
  await initSettingsDB();
  await initSchedulesDB();
  await initServicesDB();
  // Base control reads memoryDB when it starts, so it must come after initMemoryDB
  initTrimixBase();
  setupMiddleware(app);
  registerRoutes(app);
  startJobScheduler();
  // Listen on desired port
  server = app.listen(port, () => {
    logger.debug(`Server running on http://localhost:${port}`);
  });
  serverStatus.status.express.status = 'healthy';
  serverStatus.status.logger.status = 'healthy';

  // Initialize Franken once before listening
  if (!config.remoteDevMode) {
    void initFranken()
      .then(() => {
        initFrankenMonitor();
      })
      .catch(error => {
        serverStatus.status.franken.status = 'failed';
        serverStatus.status.franken.message = error instanceof Error ? error.message : String(error);

        logger.error(error);
      });
  }
  void loadWifiSignalStrength();
  setInterval(loadWifiSignalStrength, 10_000);

  // Register signal handlers for graceful shutdown
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));

  // Handle uncaught exceptions and rejections
  process.on('uncaughtException', async (err) => {
    console.error('Uncaught Exception:', err);
    logger.error(err);
    await gracefulShutdown('uncaughtException');
  });
  process.on('unhandledRejection', async (reason, promise) => {
    logger.error(`Unhandled Rejection at: ${promise}, reason: ${reason}`);
    await gracefulShutdown('unhandledRejection');
  });
}

// Actually start the server
startServer().catch((err) => {
  logger.error('Failed to start server:', err);
  process.exit(1);
});
