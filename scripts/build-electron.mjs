// Compila electron/main.ts y electron/preload.ts a dist-electron/ (CommonJS) y genera build/icon.png.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** @param {{ dev?: boolean }} [opts] */
export function electronBuildOptions(opts = {}) {
  return {
    entryPoints: {
      main: path.join(root, 'electron/main.ts'),
      preload: path.join(root, 'electron/preload.ts'),
    },
    outdir: path.join(root, 'dist-electron'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    sourcemap: opts.dev ? 'inline' : false,
    minify: !opts.dev,
    logLevel: 'warning',
    define: {
      'process.env.NODE_ENV': JSON.stringify(opts.dev ? 'development' : 'production'),
    },
  };
}

async function generateAppIcon() {
  const tmp = path.join(root, 'dist-electron', 'icons.gen.mjs');
  await build({
    entryPoints: [path.join(root, 'electron/icons.ts')],
    outfile: tmp,
    bundle: true,
    platform: 'node',
    format: 'esm',
    logLevel: 'warning',
  });
  const { renderIconPng } = await import(pathToFileURL(tmp).href);
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  fs.writeFileSync(path.join(root, 'build', 'icon.png'), renderIconPng(256));
  fs.rmSync(tmp, { force: true });
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  fs.rmSync(path.join(root, 'dist-electron'), { recursive: true, force: true });
  await build(electronBuildOptions({ dev: false }));
  await generateAppIcon();
  console.log('✓ Electron main/preload compilados en dist-electron/ y build/icon.png generado');
}
