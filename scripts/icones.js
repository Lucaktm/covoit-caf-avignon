// Genera le icone PNG dell'app (PWA) senza programmi esterni.
//
// Uso: node scripts/icones.js   (crea i file nella cartella icones/)
//
// Disegno: sfondo blu del sito, due montagne bianche e un sole arancione.
// Tutto il disegno sta nel cerchio centrale (80% della larghezza): così
// l'icona va bene anche come "maskable", cioè quando Android la ritaglia
// in un cerchio o in un quadrato arrotondato.

import { writeFile, mkdir } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CARTELLA = path.join(RADICE, 'icones');

const BLU = [11, 79, 138];
const BIANCO = [255, 255, 255];
const ARANCIONE = [224, 123, 0];

// Forme in coordinate da 0 a 1 (0,0 = in alto a sinistra).
const MONTAGNA_GRANDE = [[0.18, 0.72], [0.45, 0.30], [0.72, 0.72]];
const MONTAGNA_PICCOLA = [[0.48, 0.72], [0.64, 0.46], [0.82, 0.72]];
const SOLE = { x: 0.68, y: 0.32, r: 0.08 };

// Il punto (x, y) è dentro il triangolo? (metodo dei segni dei lati)
function dentroTriangolo(x, y, [a, b, c]) {
  const lato = (p, q) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
  const s1 = lato(a, b), s2 = lato(b, c), s3 = lato(c, a);
  return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
}

// Colore di un punto del disegno.
function colore(x, y) {
  if (dentroTriangolo(x, y, MONTAGNA_GRANDE) || dentroTriangolo(x, y, MONTAGNA_PICCOLA)) return BIANCO;
  if ((x - SOLE.x) ** 2 + (y - SOLE.y) ** 2 <= SOLE.r ** 2) return ARANCIONE;
  return BLU;
}

// Disegna l'immagine: ogni pixel è la media di 4x4 campioni (bordi morbidi).
function disegna(lato) {
  const N = 4;
  const pixel = Buffer.alloc(lato * lato * 3);
  for (let py = 0; py < lato; py++) {
    for (let px = 0; px < lato; px++) {
      const somma = [0, 0, 0];
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          const c = colore((px + (sx + 0.5) / N) / lato, (py + (sy + 0.5) / N) / lato);
          somma[0] += c[0]; somma[1] += c[1]; somma[2] += c[2];
        }
      }
      const i = (py * lato + px) * 3;
      for (let k = 0; k < 3; k++) pixel[i + k] = Math.round(somma[k] / (N * N));
    }
  }
  return pixel;
}

// --- Codifica PNG minima (formato descritto in https://www.w3.org/TR/png/) ---

// Tabella per il codice di controllo CRC32 richiesto da ogni blocco PNG.
const TABELLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = TABELLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Un blocco PNG: lunghezza, tipo (4 lettere), dati, CRC.
function blocco(tipo, dati) {
  const lunghezza = Buffer.alloc(4);
  lunghezza.writeUInt32BE(dati.length);
  const tipoEDati = Buffer.concat([Buffer.from(tipo, 'ascii'), dati]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(tipoEDati));
  return Buffer.concat([lunghezza, tipoEDati, crc]);
}

function png(lato, pixel) {
  const intestazione = Buffer.alloc(13);
  intestazione.writeUInt32BE(lato, 0);   // larghezza
  intestazione.writeUInt32BE(lato, 4);   // altezza
  intestazione[8] = 8;                   // 8 bit per colore
  intestazione[9] = 2;                   // RGB senza trasparenza
  // Ogni riga di pixel comincia con un byte "filtro" (0 = nessuno).
  const righe = Buffer.alloc(lato * (lato * 3 + 1));
  for (let y = 0; y < lato; y++) {
    pixel.copy(righe, y * (lato * 3 + 1) + 1, y * lato * 3, (y + 1) * lato * 3);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), // firma PNG
    blocco('IHDR', intestazione),
    blocco('IDAT', deflateSync(righe)),
    blocco('IEND', Buffer.alloc(0)),
  ]);
}

// 192 e 512: richieste da Android; 180: icona per iPhone (apple-touch-icon).
await mkdir(CARTELLA, { recursive: true });
for (const lato of [180, 192, 512]) {
  const file = path.join(CARTELLA, `icone-${lato}.png`);
  await writeFile(file, png(lato, disegna(lato)));
  console.log('Creato', path.relative(RADICE, file));
}
