// Test automatici della logica di calcolo.
// Lanciarli con: npm test
// "node:test" e "node:assert" sono inclusi in Node.js, niente da installare.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  coutVoiture, repartir, soldesVoiture, soldesSortie, soldesCumules,
  remboursements, formaterEuros, texteRemboursement, REGLAGES_DEFAUT,
} from '../js/calcul.js';

const AUTISTA_ESCLUSO = { ...REGLAGES_DEFAUT, conducteurPaie: false };

// Auto semplice: 100 km × 5 L/100 × 2 €/L = 10 €, più 6 € di pedaggio = 16 €.
const auto = (conducteur, passagers, extra = {}) => ({
  conducteur, passagers, km: 100, consommation: 5, prixCarburant: 2,
  peages: 6, allerRetour: false, ...extra,
});

test('costo: carburante + pedaggi, andata e ritorno raddoppia', () => {
  assert.equal(coutVoiture(auto('A', [])), 1600);
  assert.equal(coutVoiture(auto('A', [], { allerRetour: true })), 3200);
});

test('costo: indennità di usura e importo manuale', () => {
  const reglages = { ...REGLAGES_DEFAUT, indemniteKm: 0.1 };
  assert.equal(coutVoiture(auto('A', []), reglages), 2600); // +10 €
  assert.equal(coutVoiture(auto('A', [], { coutManuel: 23.45 })), 2345);
});

test('una auto con 4 persone, autista incluso', () => {
  const s = soldesVoiture(auto('Anna', ['Bea', 'Carlo', 'Dino']));
  // 16 € / 4 = 4 € ciascuno; Anna ha pagato 16, ne recupera 12.
  assert.deepEqual(s, { Anna: 1200, Bea: -400, Carlo: -400, Dino: -400 });
});

test('una auto con 4 persone, autista escluso', () => {
  const s = soldesVoiture(auto('Anna', ['Bea', 'Carlo', 'Dino']), AUTISTA_ESCLUSO);
  // 16 € / 3 passeggeri = 5,33 €, il centesimo in più al primo.
  assert.deepEqual(s, { Anna: 1600, Bea: -534, Carlo: -533, Dino: -533 });
});

test('autista escluso e nessun passeggero: nessun debito', () => {
  assert.deepEqual(soldesVoiture(auto('Anna', []), AUTISTA_ESCLUSO), { Anna: 0 });
});

test('arrotondamenti: le quote sommano sempre al totale', () => {
  assert.deepEqual(repartir(1000, 3), [334, 333, 333]);
  for (const [totale, n] of [[1, 3], [999, 7], [12345, 4], [100, 6]]) {
    const q = repartir(totale, n);
    assert.equal(q.reduce((a, b) => a + b, 0), totale);
    assert.ok(Math.max(...q) - Math.min(...q) <= 1);
  }
  // 0.1 + 0.2 in euro non deve dare errori di virgola mobile.
  assert.equal(coutVoiture({ km: 0, consommation: 0, prixCarburant: 0, peages: 0.1 + 0.2 }), 30);
});

test('più auto nella stessa uscita: la somma dei saldi è zero', () => {
  const sortie = { voitures: [
    auto('Anna', ['Bea', 'Carlo']),            // 16 € / 3
    auto('Dino', ['Elsa'], { km: 200 }),       // 26 € / 2
  ] };
  const s = soldesSortie(sortie);
  assert.deepEqual(s, { Anna: 1066, Bea: -533, Carlo: -533, Dino: 1300, Elsa: -1300 });
  assert.equal(Object.values(s).reduce((a, b) => a + b, 0), 0);
});

test('più uscite con saldi che si compensano', () => {
  // Uscita 1: guida Anna con Bea. Uscita 2: guida Bea con Anna, stessa strada.
  const sorties = [
    { voitures: [auto('Anna', ['Bea'])] },
    { voitures: [auto('Bea', ['Anna'])] },
  ];
  const s = soldesCumules(sorties);
  assert.deepEqual(s, { Anna: 0, Bea: 0 });
  assert.deepEqual(remboursements(s), []);
});

test('rimborsi: lista minima e saldi azzerati', () => {
  const soldes = { Anna: 3000, Bea: -1000, Carlo: -1500, Dino: -500, Elsa: 0 };
  const lista = remboursements(soldes);
  assert.equal(lista.length, 3); // 4 persone non in pari -> al massimo 3
  // Applicando i rimborsi tutti tornano a zero.
  const resto = { ...soldes };
  for (const r of lista) { resto[r.de] += r.montant; resto[r.a] -= r.montant; }
  assert.ok(Object.values(resto).every((v) => v === 0));
});

test('formato francese per WhatsApp', () => {
  assert.equal(formaterEuros(1234), '12,34 €');
  assert.equal(formaterEuros(5), '0,05 €');
  assert.equal(formaterEuros(-250), '-2,50 €');
  assert.equal(texteRemboursement({ de: 'Bea', a: 'Anna', montant: 400 }), 'Bea doit 4,00 € à Anna');
});
