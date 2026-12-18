// Modo desarrollo: servidor Vite (HMR del Renderer) + esbuild en watch para Main/Preload + Electron con reinicio automático.
import { createServer } from 'vite';
import { context } from 'esbuild';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { electronBuildOptions } from './build-electron.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const server = await createServer({ root, configFile: path.join(root, 'vite.config.mts') });
await server.listen();
const devUrl = server.resolvedUrls?.local[0];
if (!devUrl) throw new Error('No se pudo obtener la URL del servidor de Vite');
server.printUrls();

/** @type {import('node:child_process').ChildProcess | null} */
let child = null;
let restarting = false;

function startElectron() {
  child = spawn(String(electronPath), ['.'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, VITE_DEV_SERVER_URL: devUrl },
  });
  child.on('exit', async () => {
    if (restarting) return;
    await server.close();
    process.exit(0);
  });
}

function restartElectron() {
  if (!child) {
    startElectron();
    return;
  }
  restarting = true;
  child.once('exit', () => {
    restarting = false;
    startElectron();
  });
  child.kill();
}

const ctx = await context({
  ...electronBuildOptions({ dev: true }),
  plugins: [
    {
      name: 'restart-electron',
      setup(b) {
        b.onEnd((result) => {
          if (result.errors.length > 0) {
            console.error('✗ Error compilando Electron; se mantiene la instancia actual.');
            return;
          }
          console.log('↻ Main/Preload compilados, (re)iniciando Electron…');
          restartElectron();
        });
      },
    },
  ],
});
await ctx.watch();

const shutdown = async () => {
  restarting = true;
  child?.kill();
  await ctx.dispose();
  await server.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
