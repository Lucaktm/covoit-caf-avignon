// Riquadro "Mon compte" (passo 9): iscrizione, connessione, disconnessione,
// nome visualizzato, cancellazione dell'account.
// Senza account l'app resta utilizzabile in modalità locale (app.js).
// La sessione resta salvata nel telefono (localStorage) finché non ci si scollega.

import { SUPABASE_URL, SUPABASE_CLE } from './config.js';
import { verifierChamps, verifierNom, messageErreur, NOM_MAX, MDP_MIN } from './compte.js';

const zona = document.getElementById('compte');

// "supabase" è la variabile globale creata da js/vendor/supabase.js.
// Se la libreria non si è caricata, il riquadro lo dice e il resto dell'app funziona.
export const client = globalThis.supabase?.createClient(SUPABASE_URL, SUPABASE_CLE) ?? null;

// Stato del riquadro
let utente = null;          // account collegato (null = nessuno)
let profilo = null;         // { nom, role } letto dalla tabella profils
let modo = 'connexion';     // 'connexion' oppure 'inscription'
let aperto = false;         // riquadro aperto o chiuso
let stato = { testo: '', errore: false };   // ultimo messaggio mostrato
let occupato = false;       // richiesta in corso: bottoni disattivati

const RUOLI = { membre: 'membre', encadrant: 'encadrant', admin: 'administrateur' };

// Protegge il testo degli utenti prima di metterlo nell'HTML (come in app.js).
function echapper(testo) {
  return String(testo ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function annoncer(testo, errore = false) {
  stato = { testo, errore };
}

// ---------- Costruzione del riquadro ----------

function htmlStato() {
  const classe = stato.testo ? (stato.errore ? 'alerte' : 'message') : '';
  return `<p id="statut-compte" class="${classe}" role="status" aria-live="polite" tabindex="-1">${echapper(stato.testo)}</p>`;
}

function htmlScollegato() {
  const iscrizione = modo === 'inscription';
  return `
    <summary>Mon compte : se connecter ou créer un compte</summary>
    <p class="aide">Un compte sert à partager les sorties avec le club.
      Sans compte, l'application fonctionne en mode local sur cet appareil.</p>
    <form id="f-compte" novalidate>
      <h3>${iscrizione ? 'Créer un compte' : 'Se connecter'}</h3>
      <label for="c-email">E-mail</label>
      <input id="c-email" type="email" autocomplete="email" inputmode="email" required>
      <label for="c-mdp">Mot de passe${iscrizione ? ` (${MDP_MIN} caractères minimum)` : ''}</label>
      <input id="c-mdp" type="password" required
        autocomplete="${iscrizione ? 'new-password' : 'current-password'}">
      <div class="case">
        <input id="c-voir" type="checkbox">
        <label for="c-voir">Afficher le mot de passe</label>
      </div>
      ${iscrizione ? `
        <label for="c-nom">Votre nom</label>
        <span class="aide" id="c-nom-aide">Visible par les membres de vos sorties.</span>
        <input id="c-nom" type="text" autocomplete="name" maxlength="${NOM_MAX}" required
          aria-describedby="c-nom-aide">` : ''}
      <p class="boutons">
        <button type="submit" ${occupato ? 'disabled' : ''}>${iscrizione ? 'Créer mon compte' : 'Se connecter'}</button>
        <button type="button" class="petit" data-action="mode">
          ${iscrizione ? 'J\'ai déjà un compte' : 'Créer un compte'}</button>
      </p>
    </form>
    ${htmlStato()}`;
}

function htmlCollegato() {
  const nome = profilo?.nom ?? utente.email;
  const ruolo = RUOLI[profilo?.role];
  return `
    <summary>Connecté : ${echapper(nome)}</summary>
    <p>E-mail : ${echapper(utente.email)}${ruolo ? `<br>Rôle : ${ruolo}` : ''}</p>
    <form id="f-nom" novalidate>
      <label for="c-nouveau-nom">Nom affiché</label>
      <div class="ligne">
        <input id="c-nouveau-nom" type="text" autocomplete="name" maxlength="${NOM_MAX}"
          value="${echapper(profilo?.nom ?? '')}">
        <button type="submit" ${occupato ? 'disabled' : ''}>Enregistrer</button>
      </div>
    </form>
    <p class="boutons">
      <button type="button" class="petit" data-action="deconnexion" ${occupato ? 'disabled' : ''}>Se déconnecter</button>
      <button type="button" class="danger" data-action="supprimer" ${occupato ? 'disabled' : ''}>Supprimer mon compte</button>
    </p>
    ${htmlStato()}`;
}

// Ricostruisce il riquadro, rimettendo quello che era già scritto nei campi
// (se un errore costringesse a riscrivere e-mail e password sarebbe fastidioso).
// Se l'elemento che aveva il focus sparisce, il focus va sul messaggio,
// così chi usa tastiera o lettore di schermo non si perde.
function rendre() {
  const focusDentro = zona.contains(document.activeElement);
  const idFocus = document.activeElement?.id;
  const scritti = [...zona.querySelectorAll('input')]
    .map((i) => [i.id, i.type === 'checkbox' ? i.checked : i.value]);
  zona.innerHTML = `<details class="compte" ${aperto ? 'open' : ''}>
    ${utente ? htmlCollegato() : htmlScollegato()}</details>`;
  for (const [id, valore] of scritti) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = valore; else el.value = valore;
  }
  const mdp = document.getElementById('c-mdp');
  if (mdp && document.getElementById('c-voir').checked) mdp.type = 'text';
  if (!focusDentro) return;
  const el = (idFocus && document.getElementById(idFocus)) || document.getElementById('statut-compte');
  el?.focus();
}

// ---------- Dati dell'account ----------

// Legge nome e ruolo. Senza rete si usa il nome salvato nell'account.
async function caricaProfilo() {
  if (!utente) { profilo = null; return; }
  const { data, error } = await client.from('profils').select('nom, role').eq('id', utente.id).single();
  profilo = error ? { nom: utente.user_metadata?.nom || utente.email, role: null } : data;
}

// Esegue un'azione con i bottoni disattivati, poi ridisegna.
async function agire(azione) {
  occupato = true;
  rendre();
  try {
    await azione();
  } catch (e) {
    annoncer(messageErreur(e), true);
  }
  occupato = false;
  rendre();
}

async function inviaCompte() {
  const campi = {
    email: document.getElementById('c-email').value.trim(),
    mdp: document.getElementById('c-mdp').value,
    nom: document.getElementById('c-nom')?.value.trim(),
  };
  const iscrizione = modo === 'inscription';
  const problema = verifierChamps(campi, iscrizione);
  if (problema) { annoncer(problema, true); return rendre(); }

  await agire(async () => {
    const { data, error } = iscrizione
      ? await client.auth.signUp({ email: campi.email, password: campi.mdp, options: { data: { nom: campi.nom } } })
      : await client.auth.signInWithPassword({ email: campi.email, password: campi.mdp });
    if (error) return annoncer(messageErreur(error), true);
    if (!data.session) return annoncer('Compte créé. Ouvrez le lien reçu par e-mail pour l\'activer.');
    utente = data.user;
    await caricaProfilo();
    modo = 'connexion';
    annoncer(iscrizione ? `Compte créé. Bienvenue ${profilo.nom} !` : `Connecté. Bonjour ${profilo.nom} !`);
  });
}

async function inviaNome() {
  const nom = document.getElementById('c-nouveau-nom').value.trim();
  const problema = verifierNom(nom);
  if (problema) { annoncer(problema, true); return rendre(); }
  await agire(async () => {
    const { error } = await client.from('profils').update({ nom }).eq('id', utente.id);
    if (error) return annoncer(messageErreur(error), true);
    profilo = { ...profilo, nom };
    annoncer('Nom enregistré.');
  });
}

async function scollega() {
  await agire(async () => {
    const { error } = await client.auth.signOut();
    if (error) return annoncer(messageErreur(error), true);
    utente = null;
    profilo = null;
    annoncer('Déconnecté. Le mode local reste disponible.');
  });
}

async function cancellaAccount() {
  const avvisoAdmin = profilo?.role === 'admin'
    ? '\n\nVous êtes administrateur : nommez d\'abord un autre administrateur, sinon le club n\'en aura plus.'
    : '';
  const ok = confirm('Supprimer définitivement votre compte ?\n\n'
    + 'Votre nom restera dans les sorties passées (pour que les comptes des autres ne changent pas), '
    + 'mais vous ne pourrez plus vous connecter. Les données du mode local sur cet appareil ne sont pas touchées.'
    + avvisoAdmin);
  if (!ok) return;
  await agire(async () => {
    const { error } = await client.rpc('supprimer_mon_compte');
    if (error) return annoncer(messageErreur(error), true);
    // L'account non esiste più: si cancella solo la sessione salvata qui.
    await client.auth.signOut({ scope: 'local' });
    utente = null;
    profilo = null;
    annoncer('Compte supprimé.');
  });
}

// ---------- Reazioni ----------

if (!client) {
  zona.innerHTML = '<p class="alerte">Compte indisponible (bibliothèque non chargée). Le mode local fonctionne.</p>';
} else {
  // Il riquadro ricorda se è aperto o chiuso (evento "toggle" di <details>).
  zona.addEventListener('toggle', (e) => { aperto = e.target.open; }, true);

  zona.addEventListener('submit', (e) => {
    e.preventDefault();
    if (occupato) return;
    if (e.target.id === 'f-compte') inviaCompte();
    if (e.target.id === 'f-nom') inviaNome();
  });

  zona.addEventListener('change', (e) => {
    if (e.target.id === 'c-voir') {
      document.getElementById('c-mdp').type = e.target.checked ? 'text' : 'password';
    }
  });

  zona.addEventListener('click', (e) => {
    const azione = e.target.closest('[data-action]')?.dataset.action;
    if (!azione || occupato) return;
    if (azione === 'mode') {
      modo = modo === 'connexion' ? 'inscription' : 'connexion';
      annoncer('');
      rendre();
      document.getElementById('c-email').focus();
    }
    if (azione === 'deconnexion') scollega();
    if (azione === 'supprimer') cancellaAccount();
  });

  // Sessione salvata, o cambiata in un'altra scheda. Il codice gira dopo
  // (setTimeout) perché Supabase sconsiglia di chiamarlo dentro questo evento.
  // Solo i cambi di account ridisegnano: il rinnovo automatico della sessione
  // non deve cancellare quello che si sta scrivendo.
  client.auth.onAuthStateChange((evento, sessione) => {
    setTimeout(async () => {
      const nuovo = sessione?.user ?? null;
      if (evento !== 'INITIAL_SESSION' && nuovo?.id === utente?.id) return;
      utente = nuovo;
      await caricaProfilo();
      rendre();
    }, 0);
  });
}
