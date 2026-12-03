// Controlli sulla PWA: la lista dei file salvati dal service worker (sw.js)
// deve essere completa, altrimenti l'app offline si apre "a pezzi".

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Legge la lista FILES scritta in sw.js.
async function fileDelServiceWorker() {
  const testo = await readFile(path.join(RADICE, 'sw.js'), 'utf8');
  const blocco = testo.match(/const FILES = \[([\s\S]*?)\];/)[1];
  return [...blocco.matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

test('ogni file elencato in sw.js esiste', async () => {
  for (const file of await fileDelServiceWorker()) {
    if (file === './') continue;
    await access(path.join(RADICE, file));   // errore se il file manca
  }
});

test('tutti i file JavaScript dell\'app sono elencati in sw.js', async () => {
  const lista = await fileDelServiceWorker();
  for (const nome of await readdir(path.join(RADICE, 'js'))) {
    if (nome.endsWith('.js')) assert.ok(lista.includes(`js/${nome}`), `manca js/${nome} in sw.js`);
  }
});

test('le icone del manifest esistono', async () => {
  const manifest = JSON.parse(await readFile(path.join(RADICE, 'manifest.webmanifest'), 'utf8'));
  for (const icona of manifest.icons) await access(path.join(RADICE, icona.src));
});
