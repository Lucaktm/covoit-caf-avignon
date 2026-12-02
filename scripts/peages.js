// Prepara il file data/peages.json a partire dai dati aperti OpenTollData
// (https://github.com/louis2038/OpenTollData, licenza ODbL 1.0).
//
// Uso: npm run peages   (da rilanciare quando OpenTollData si aggiorna)
//
// Perché un file nostro invece di leggere direttamente GitHub dall'app?
// I dati originali sono sparsi in una dozzina di CSV (uno per gestore e tipo):
// li riuniamo in un solo file più piccolo, servito insieme all'app.
// Il file prodotto è una "base di dati derivata": per la licenza ODbL resta
// sotto ODbL e deve citare la fonte (lo facciamo nel file e nell'app).

import { writeFile, mkdir } from 'node:fs/promises';

const BASE = 'https://raw.githubusercontent.com/louis2038/OpenTollData/main/parse';

// Per ogni gestore: file delle stazioni (coordinate), prezzi "chiusi"
// (da un casello d'ingresso a uno d'uscita) e prezzi "aperti" (forfait).
const GESTORI = {
  ASF: ['ASF/ASF_toll_info.csv', 'ASF/ASF_data_price_close_2025.csv', 'ASF/ASF_data_price_open_2025.csv'],
  APRR: ['APRR/APRR_toll_info.csv', 'APRR/APRR_data_price_close_2026.csv', 'APRR/APRR_data_price_open_2026.csv'],
  AREA: ['AREA/AREA_toll_info.csv', 'AREA/AREA_data_price_close.csv', 'AREA/AREA_data_price_open.csv'],
  COFIROUTE: ['COFIROUTE/COFIROUTE_toll_info_2026.csv', 'COFIROUTE/COFIROUTE_data_price_close_2026.csv',
    'COFIROUTE/COFIROUTE_data_price_open_2026.csv'],
};

// Scarica un CSV separato da ";" e lo trasforma in una lista di oggetti
// { nomeColonna: valore }.
async function lireCsv(percorso) {
  const risposta = await fetch(`${BASE}/${percorso}`);
  if (!risposta.ok) throw new Error(`${percorso} : HTTP ${risposta.status}`);
  const righe = (await risposta.text()).split(/\r?\n/).filter((r) => r.trim() !== '');
  const colonne = righe[0].split(';').map((c) => c.trim());
  return righe.slice(1).map((riga) => {
    const valori = riga.split(';');
    return Object.fromEntries(colonne.map((c, i) => [c, (valori[i] ?? '').trim()]));
  });
}

// "2,3" o "2.30" -> 2.3 ; vuoto o non valido -> null
function nombre(testo) {
  const n = Number(String(testo).replace(',', '.'));
  return testo !== '' && Number.isFinite(n) ? n : null;
}

const risultato = {
  source: 'OpenTollData - https://github.com/louis2038/OpenTollData',
  licence: 'ODbL 1.0 - https://opendatacommons.org/licenses/odbl/1-0/',
  attribution: 'Péages : OpenTollData (Louis Triouleyre-Roberjot), ODbL. '
    + 'Positions : © contributeurs OpenStreetMap.',
  genere: new Date().toISOString().slice(0, 10),
  gestionnaires: Object.keys(GESTORI),
  // [gestore, nome, latitudine, longitudine, "close" o "open"]
  stations: [],
  // ferme[gestore]["INGRESSO|USCITA"] = prezzo classe 1 (auto) in €
  ferme: {},
  // ouvert[gestore][nome] = prezzo forfettario classe 1 in €
  ouvert: {},
};

for (const [gestore, [fileInfo, fileChiusi, fileAperti]] of Object.entries(GESTORI)) {
  const info = await lireCsv(fileInfo);
  for (const s of info) {
    const lat = nombre(s.lat);
    const lon = nombre(s.lon);
    if (lat == null || lon == null) continue; // stazione senza posizione: inutilizzabile
    risultato.stations.push([gestore, s.name, lat, lon, s.type]);
  }

  risultato.ferme[gestore] = {};
  for (const p of await lireCsv(fileChiusi)) {
    const prezzo = nombre(p.price1);
    if (prezzo != null) risultato.ferme[gestore][`${p.name_from}|${p.name_to}`] = prezzo;
  }

  risultato.ouvert[gestore] = {};
  for (const p of await lireCsv(fileAperti)) {
    const prezzo = nombre(p.price1);
    if (prezzo != null) risultato.ouvert[gestore][p.name] = prezzo;
  }

  console.log(`${gestore} : ${info.length} stations, `
    + `${Object.keys(risultato.ferme[gestore]).length} tarifs fermés, `
    + `${Object.keys(risultato.ouvert[gestore]).length} tarifs ouverts`);
}

await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(new URL('../data/peages.json', import.meta.url), JSON.stringify(risultato));
console.log('Fichier écrit : data/peages.json');
