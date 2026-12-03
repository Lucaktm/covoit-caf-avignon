// Test delle regole dell'account (controlli dei campi, messaggi di errore).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifierChamps, verifierNom, messageErreur, MDP_MIN, NOM_MAX } from '../js/compte.js';

test('connessione: e-mail e password richieste', () => {
  assert.equal(verifierChamps({ email: 'a@b.fr', mdp: 'x' }), null);
  assert.match(verifierChamps({ email: 'pas-une-adresse', mdp: 'x' }), /e-mail/);
  assert.match(verifierChamps({ email: 'a@b.fr', mdp: '' }), /mot de passe/);
  // Gli spazi attorno all'e-mail (copia-incolla) non sono un errore
  assert.equal(verifierChamps({ email: '  a@b.fr ', mdp: 'x' }), null);
});

test('iscrizione: password lunga abbastanza e nome', () => {
  const buono = { email: 'a@b.fr', mdp: 'x'.repeat(MDP_MIN), nom: 'Anne' };
  assert.equal(verifierChamps(buono, true), null);
  assert.match(verifierChamps({ ...buono, mdp: 'x'.repeat(MDP_MIN - 1) }, true), /au moins/);
  assert.match(verifierChamps({ ...buono, nom: '   ' }, true), /nom/);
});

test('nome visualizzato: non vuoto e non troppo lungo', () => {
  assert.equal(verifierNom('Luca'), null);
  assert.ok(verifierNom(''));
  assert.ok(verifierNom(undefined));
  assert.equal(verifierNom('x'.repeat(NOM_MAX)), null);
  assert.ok(verifierNom('x'.repeat(NOM_MAX + 1)));
});

test('errori di Supabase tradotti in francese', () => {
  assert.equal(messageErreur(null), '');
  assert.match(messageErreur({ code: 'invalid_credentials', message: 'Invalid login credentials' }), /incorrect/);
  assert.match(messageErreur({ code: 'user_already_exists' }), /existe déjà/);
  // Senza rete: il mode local resta disponibile
  assert.match(messageErreur({ status: 0, message: 'Failed to fetch' }), /internet/);
  assert.match(messageErreur(new TypeError('Failed to fetch')), /internet/);
  // Errore sconosciuto: si mostra il testo originale
  assert.match(messageErreur({ message: 'Boom' }), /Boom/);
});
