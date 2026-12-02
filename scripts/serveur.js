// Piccolo server web locale, solo per provare l'app sul proprio computer.
// Non serve per la pubblicazione: GitHub Pages fa questo lavoro da solo.
//
// Uso: npm start   poi aprire http://localhost:8000 nel browser.
// Per fermarlo: Ctrl+C nel terminale.
//
// Perché serve un server? I moduli JavaScript (import/export) non funzionano
// se si apre index.html con un doppio clic (indirizzo "file://"): il browser
// li blocca per sicurezza. Con un server l'indirizzo diventa "http://" e tutto va.

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORTA = 8000;

// La cartella del progetto (quella che contiene index.html),
// cioè la cartella "sopra" a scripts/.
const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Il browser deve sapere che tipo di file riceve (pagina, stile, script...).
const TIPI = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

const server = http.createServer(async (richiesta, risposta) => {
  // Dall'indirizzo richiesto (es. "/css/style.css?v=2") teniamo solo il percorso.
  const percorsoUrl = decodeURIComponent(new URL(richiesta.url, 'http://localhost').pathname);

  // Trasformiamo il percorso in un file sul disco, dentro la cartella del progetto.
  let file = path.join(RADICE, percorsoUrl);

  // Sicurezza: rifiutiamo i percorsi che escono dalla cartella (es. "/../../segreti").
  if (file !== RADICE && !file.startsWith(RADICE + path.sep)) {
    risposta.writeHead(403).end('Accès interdit');
    return;
  }

  try {
    // Se è una cartella, mostriamo il suo index.html.
    if ((await stat(file)).isDirectory()) {
      file = path.join(file, 'index.html');
    }
    const contenuto = await readFile(file);
    const tipo = TIPI[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
    risposta.writeHead(200, {
      'Content-Type': tipo,
      // Niente cache: ogni modifica ai file si vede subito ricaricando la pagina.
      'Cache-Control': 'no-store',
    });
    risposta.end(contenuto);
  } catch {
    // File inesistente (o illeggibile): errore 404 classico.
    risposta.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    risposta.end('Page introuvable');
  }
});

// "127.0.0.1" = il server è raggiungibile solo da questo computer, non dalla rete.
server.listen(PORTA, '127.0.0.1', () => {
  console.log(`Server avviato: apri http://localhost:${PORTA} nel browser (Ctrl+C per fermarlo)`);
});
