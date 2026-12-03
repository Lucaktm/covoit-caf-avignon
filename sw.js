// Service worker: un piccolo programma che il browser tiene accanto all'app.
// Salva una copia dei file dell'app, così l'app si apre anche senza rete
// (in modalità manuale: i servizi esterni, come itinerari e prezzi, restano online).
//
// Strategia "prima la rete": se la rete c'è si prende sempre la versione nuova
// (e si aggiorna la copia); se manca si usa la copia salvata.
//
// Quando si aggiunge un file all'app, aggiungerlo anche a FILES qui sotto
// e cambiare VERSION, così i telefoni scaricano la nuova lista.

const VERSION = 'covoit-v3';

// Percorsi relativi: funzionano sia su localhost sia su GitHub Pages
// (dove l'app sta in /covoit-caf-avignon/).
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/app.js',
  'js/calcul.js',
  'js/donnees.js',
  'js/peages.js',
  'js/services.js',
  'js/config.js',
  'js/compte.js',
  'js/compte-ui.js',
  'js/vendor/supabase.js',
  'data/peages.json',
  'icones/icone-180.png',
  'icones/icone-192.png',
  'icones/icone-512.png',
];

// Installazione: si scaricano tutti i file della lista.
self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting()),   // attivare subito la nuova versione
  );
});

// Attivazione: si cancellano le copie delle versioni precedenti.
self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nomi) => Promise.all(nomi.filter((n) => n !== VERSION).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

// Ogni richiesta dell'app passa di qui.
self.addEventListener('fetch', (evento) => {
  const richiesta = evento.request;
  // Solo i file dell'app stessa (stesso indirizzo) e solo letture (GET).
  // Le API esterne (IGN, carburanti, Supabase) non vengono mai salvate.
  if (richiesta.method !== 'GET' || new URL(richiesta.url).origin !== self.location.origin) return;

  evento.respondWith(
    fetch(richiesta)
      .then((risposta) => {
        if (risposta.ok) {
          const copia = risposta.clone();
          caches.open(VERSION).then((cache) => cache.put(richiesta, copia));
        }
        return risposta;
      })
      // Niente rete: copia salvata (ignoreSearch: "app.js?v=2" vale come "app.js").
      .catch(() => caches.match(richiesta, { ignoreSearch: true })),
  );
});
