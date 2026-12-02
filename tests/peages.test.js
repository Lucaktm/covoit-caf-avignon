// Test della stima dei pedaggi e della media dei prezzi carburante,
// con dati inventati ma realistici (nessun accesso alla rete).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { troncons, preparerDonnees, estimerPeages, texteEstimation, distance } from '../js/peages.js';
import { moyennePrix } from '../js/services.js';
import { voitureComplete, nouvelleVoiture } from '../js/donnees.js';

// Piccola autostrada immaginaria lungo il meridiano 5° est, verso nord.
// 0,01° di latitudine = circa 1,1 km.
const DONNEES = preparerDonnees({
  gestionnaires: ['ASF'],
  stations: [
    ['ASF', 'SUD', 44.00, 5.0, 'close'],
    ['ASF', 'MILIEU', 44.10, 5.003, 'close'],   // svincolo a ~240 m: superato senza uscire
    ['ASF', 'PEAGE DE NORD', 44.20, 5.0, 'close'], // barriera sulla carreggiata
    ['ASF', 'FIN', 44.30, 5.0, 'close'],
  ],
  ferme: { ASF: { 'SUD|PEAGE DE NORD': 7.8, 'MILIEU|PEAGE DE NORD': 4.1 } },
  ouvert: { ASF: {} },
});

// Un passo dell'itinerario da lat1 a lat2 (punti ogni 0,005°).
function pas(lat1, lat2, peage, gestionnaire = 'ASF') {
  const points = [];
  for (let lat = lat1; lat <= lat2 + 1e-9; lat += 0.005) points.push([5.0, Math.round(lat * 1000) / 1000]);
  return { points, km: (lat2 - lat1) * 111, peage, gestionnaire: peage ? gestionnaire : '' };
}

test('distanza: 0,01° di latitudine è circa 1,1 km', () => {
  assert.ok(Math.abs(distance([5, 44], [5, 44.01]) - 1112) < 5);
});

test('tratti a pedaggio: un breve buco libero viene ignorato', () => {
  const lista = troncons([pas(43.9, 44.0, false), pas(44.0, 44.1, true), pas(44.1, 44.11, false),
    pas(44.11, 44.2, true), pas(44.2, 44.5, false)]);
  assert.equal(lista.length, 1); // buco di ~1 km: un solo tratto
  const separati = troncons([pas(44.0, 44.1, true), pas(44.1, 44.2, false), pas(44.2, 44.3, true)]);
  assert.equal(separati.length, 2); // buco di ~11 km: due tratti
});

test('ingresso + barriera: si paga alla barriera, lo svincolo superato è ignorato', () => {
  const r = estimerPeages([pas(43.9, 44.0, false), pas(44.0, 44.25, true), pas(44.25, 44.4, false)], DONNEES);
  assert.equal(r.montant, 7.8);
  assert.deepEqual(r.trajets.map((t) => `${t.de}>${t.a}`), ['SUD>PEAGE DE NORD']);
});

test('percorso senza pedaggi', () => {
  const r = estimerPeages([pas(43.9, 44.4, false)], DONNEES);
  assert.equal(r.montant, 0);
  assert.equal(texteEstimation(r), 'Aucun péage sur ce trajet.');
});

test('gestore senza dati: pedaggio non stimato', () => {
  const r = estimerPeages([pas(43.9, 44.0, false), pas(44.0, 44.25, true),
    pas(44.25, 44.3, false), pas(44.3, 44.6, true, 'ESCOTA')], DONNEES);
  assert.equal(r.montant, null);
  assert.match(texteEstimation(r), /non estimé.*ESCOTA/);
});

test('coppia di caselli senza tariffa: pedaggio non stimato', () => {
  // Ingresso a SUD, uscita a FIN senza barriera: la tariffa SUD|FIN non esiste.
  const r = estimerPeages([pas(43.9, 44.0, false), pas(44.0, 44.15, true), pas(44.15, 44.3, true),
    pas(44.3, 44.4, false)].map((p) => ({ ...p, points: p.points.filter(([, lat]) => lat < 44.19 || lat > 44.21) })),
  DONNEES);
  assert.equal(r.montant, null);
  assert.ok(r.probleme);
});

test('prezzo medio del carburante: ignora prezzi vecchi e mancanti', () => {
  const oggi = new Date('2026-12-02T12:00:00Z');
  const stazioni = [
    { gazole_prix: 1.70, gazole_maj: '2026-12-01T08:00:00+00:00' },
    { gazole_prix: 1.80, gazole_maj: '2026-12-02T09:00:00+00:00' },
    { gazole_prix: 1.50, gazole_maj: '2026-10-01T09:00:00+00:00' }, // troppo vecchio
    { gazole_prix: null, gazole_maj: null },                       // non venduto
  ];
  assert.deepEqual(moyennePrix(stazioni, 'gazole', oggi),
    { prix: 1.75, stations: 2, majMin: '2026-12-01', majMax: '2026-12-02' });
  assert.equal(moyennePrix([], 'gazole', oggi), null);
});

test('auto incompleta se il pedaggio non è stimato e non è stato inserito', () => {
  const v = { ...nouvelleVoiture(), conducteur: 'Anna', km: 100, prixCarburant: 1.8 };
  v.infoAuto = { peagesOk: false };
  assert.equal(voitureComplete(v), false);
  v.peages = 12.5; // inserito a mano
  assert.equal(voitureComplete(v), true);
});
