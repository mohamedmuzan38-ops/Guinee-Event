import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const serverDir = path.join(rootDir, 'server');
const clientDir = path.join(rootDir, 'client');
const viteBin = path.join(clientDir, 'node_modules', 'vite', 'bin', 'vite.js');

function canBindPort(port, host = '0.0.0.0') {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, host);
  });
}

async function pickFreePort(candidates) {
  for (const port of candidates) {
    if (await canBindPort(port, '0.0.0.0')) {
      return port;
    }
  }
  return candidates[0];
}

const preferredApiPort = Number(process.env.PORT || 0);
const apiCandidates = preferredApiPort
  ? [preferredApiPort]
  : [4000, 4010, 4011, 4012, 4013, 4014, 4015, 4020];
const apiPort = await pickFreePort(apiCandidates);
const webPort = await pickFreePort([5173, 5174, 5175, 5176]);

if (!preferredApiPort && apiPort !== 4000) {
  console.log(`[Guinée-Event] Le port 4000 étant déjà occupé, l’API utilisera le port ${apiPort}.`);
}

console.log(
  `[Guinée-Event] Démarrage du serveur API (http://localhost:${apiPort}) et du frontend Vite (http://localhost:${webPort}/)...`
);

const apiChild = spawn(process.execPath, ['--watch', 'src/index.js'], {
  cwd: serverDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    PORT: String(apiPort),
  },
});

const webChild = spawn(process.execPath, [viteBin, '--port', String(webPort)], {
  cwd: clientDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_API_TARGET: `http://localhost:${apiPort}`,
  },
});

let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of [webChild, apiChild]) {
    if (child && !child.killed && child.exitCode === null) {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore cleanup error
      }
    }
  }
  setTimeout(() => process.exit(exitCode), 150).unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

apiChild.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`[Guinée-Event] Le serveur API s’est arrêté (code ${code ?? 0}).`);
    shutdown(code || 1);
  }
});

webChild.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`[Guinée-Event] Vite s’est arrêté (code ${code ?? 0}).`);
    shutdown(code || 1);
  }
});
