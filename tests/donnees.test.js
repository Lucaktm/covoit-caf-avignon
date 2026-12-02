// Test della gestione dei dati (lettura numeri, salvataggio, riassunto).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  lireNombre, ecrireNombre, voitureComplete, personnesEnDouble, texteResume,
  validerImport, charger, sauver, etatVide, nouvelleVoiture, CLE_STOCKAGE,
} from '../js/donnees.js';
import { REGLAGES_DEFAUT } from '../js/calcul.js';

// Finto localStorage per i test (in Node non esiste).
function fauxStockage() {
  const dati = {};
  return { getItem: (k) => dati[k] ?? null, setItem: (k, v) => { dati[k] = v; } };
}

test('lettura dei numeri scritti alla francese', () => {
  assert.equal(lireNombre('1,85'), 1.85);
  assert.equal(lireNombre(' 297.2 '), 297.2);
  assert.equal(lireNombre(''), null);
  assert.equal(lireNombre('abc'), null);
  assert.equal(lireNombre('-3'), null);
  assert.equal(ecrireNombre(1.85), '1,85');
  assert.equal(ecrireNombre(null), '');
});

test('auto completa solo con i dati necessari', () => {
  const v = nouvelleVoiture();
  assert.equal(voitureComplete(v), false);
  v.conducteur = 'Anna';
  assert.equal(voitureComplete(v), false);
  v.coutManuel = 40;
  assert.equal(voitureComplete(v), true);
  v.coutManuel = null;
  v.km = 100;
  v.prixCarburant = 1.8;
  assert.equal(voitureComplete(v), true);
});

test('persone presenti in due auto', () => {
  const sortie = { voitures: [
    { conducteur: 'Anna', passagers: ['Bea'] },
    { conducteur: 'Carlo', passagers: ['Bea'] },
  ] };
  assert.deepEqual(personnesEnDouble(sortie), ['Bea']);
});

test('riassunto per WhatsApp', () => {
  const sortie = {
    date: '2027-01-12', nom: 'Mont Ventoux', arrivee: 'Bédoin',
    voitures: [{
      conducteur: 'Anna', passagers: ['Bea', 'Carlo', 'Dino'], km: 100,
      consommation: 5, prixCarburant: 2, peages: 6, allerRetour: false, coutManuel: null,
    }],
  };
  const testo = texteResume(sortie, REGLAGES_DEFAUT);
  assert.match(testo, /Mont Ventoux \(12\/01\/2027\)/);
  assert.match(testo, /Voiture de Anna \(Anna, Bea, Carlo, Dino\) : 16,00 €/);
  assert.match(testo, /- Bea doit 4,00 € à Anna/);
});

test('import: rifiuta file sbagliati, completa le impostazioni mancanti', () => {
  assert.throws(() => validerImport({ foo: 1 }));
  assert.throws(() => validerImport(null));
  const dati = validerImport({ participants: ['Anna'], sorties: [], reglages: { indemniteKm: 0.05 } });
  assert.equal(dati.reglages.indemniteKm, 0.05);
  assert.equal(dati.reglages.conducteurPaie, true);
});

test('salvataggio e rilettura nel browser', () => {
  const stockage = fauxStockage();
  assert.deepEqual(charger(stockage), etatVide());
  const etat = { ...etatVide(), participants: ['Anna', 'Bea'] };
  sauver(stockage, etat);
  assert.deepEqual(charger(stockage).participants, ['Anna', 'Bea']);
  // Dati rovinati: si riparte da zero senza errori.
  stockage.setItem(CLE_STOCKAGE, '{rovinato');
  assert.deepEqual(charger(stockage), etatVide());
});
