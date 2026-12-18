// Test runner wrapper shared by `npm test` and the JetBrains Node run configuration.
// Prepares test-data, loads .env.test, applies the Prisma test migrations, then runs mocha
// (configured in .mocharc.json) with any arguments passed to this script (e.g. a reporter or test globs).
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(serverRoot);

// Load test env vars into this process so the migration and the test child inherit them.
process.loadEnvFile(path.join(serverRoot, '.env.test'));

// Mocha entry point installed with the server package.
const mochaBin = path.join(serverRoot, 'node_modules', 'mocha', 'bin', 'mocha.js');

// Make sure the test database folder exists, then bring the schema up to date.
mkdirSync(path.join(serverRoot, 'test-data'), { recursive: true });
execFileSync('npx', ['prisma', 'migrate', 'deploy'], { stdio: 'inherit', env: process.env });

const child = spawn(
  process.execPath,
  [mochaBin, ...process.argv.slice(2)],
  { stdio: 'inherit', env: process.env },
);

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
