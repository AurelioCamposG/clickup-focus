// Vacía release/ antes de empaquetar para que solo quede el instalador de la versión actual.
// Las versiones anteriores se pueden regenerar desde su etiqueta de git (vX.Y.Z).
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const releaseDir = resolve(fileURLToPath(new URL('..', import.meta.url)), 'release');

if (!existsSync(releaseDir)) {
  console.log('✓ release/ no existe; nada que limpiar');
  process.exit(0);
}

const entries = readdirSync(releaseDir);
const locked = [];
for (const name of entries) {
  try {
    rmSync(join(releaseDir, name), { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
  } catch (err) {
    locked.push(`${name} (${err.code ?? err.message})`);
  }
}

if (locked.length > 0) {
  console.error('✗ No se pudo vaciar release/. ¿Está abierta la app portable o algún instalador?');
  for (const item of locked) console.error(`  - ${item}`);
  console.error('Cierra ClickUp Focus (bandeja → Salir) y vuelve a ejecutar npm run dist.');
  process.exit(1);
}

console.log(`✓ release/ vaciada (${entries.length} elementos eliminados)`);
