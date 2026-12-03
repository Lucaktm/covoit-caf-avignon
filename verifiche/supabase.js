// Prove del passo 8 (vedi supabase.html). Ogni riga del risultato comincia
// con OK o ERREUR, così si vede subito cosa non va.

import { SUPABASE_URL, SUPABASE_CLE } from '../js/config.js';

// "supabase" è la variabile globale creata da js/vendor/supabase.js.
const client = supabase.createClient(SUPABASE_URL, SUPABASE_CLE);

const $ = (id) => document.getElementById(id);

// Scrive le righe del risultato nel riquadro <pre>.
function scrivi(id, righe) {
  $(id).textContent = righe.join('\n');
}

// 1. Progetto raggiungibile, conferma e-mail spenta, tabelle chiuse ai non collegati.
$('b-projet').addEventListener('click', async () => {
  const righe = [];
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_CLE } });
    const reglages = await r.json();
    righe.push(r.ok ? 'OK  le service répond' : `ERREUR  statut ${r.status}`);
    righe.push(reglages.mailer_autoconfirm
      ? 'OK  confirmation e-mail désactivée'
      : 'ERREUR  la confirmation e-mail est encore active (Authentication > Email)');
  } catch (e) {
    righe.push(`ERREUR  réseau : ${e.message}`);
  }

  // Da non collegati ogni tabella deve rispondere "permission denied" (codice 42501).
  // Se invece risponde "tabella non trovata", schema.sql non è stato eseguito.
  await client.auth.signOut();
  for (const tabella of ['profils', 'sorties', 'participants', 'voitures', 'paiements', 'invitations']) {
    const { error } = await client.from(tabella).select('*').limit(1);
    if (error?.code === '42501') righe.push(`OK  ${tabella} : existe, fermée aux visiteurs`);
    else if (error) righe.push(`ERREUR  ${tabella} : ${error.message} (schema.sql exécuté ?)`);
    else righe.push(`ERREUR  ${tabella} : lisible sans connexion !`);
  }
  scrivi('r-projet', righe);
});

// 2. Account
async function mostraUtente(prefisso) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) return scrivi('r-compte', [prefisso, 'Non connecté']);
  const { data: profil, error } = await client.from('profils').select('nom, role').eq('id', user.id).single();
  scrivi('r-compte', [
    prefisso,
    `Connecté : ${user.email}`,
    error ? `ERREUR  profil : ${error.message}` : `OK  profil créé : ${profil.nom} (${profil.role})`,
  ]);
}

$('b-inscription').addEventListener('click', async () => {
  const { error } = await client.auth.signUp({
    email: $('email').value.trim(),
    password: $('mdp').value,
    options: { data: { nom: $('nom').value.trim() } },   // letto dal trigger creer_profil
  });
  await mostraUtente(error ? `ERREUR  ${error.message}` : 'OK  compte créé');
});

$('b-connexion').addEventListener('click', async () => {
  const { error } = await client.auth.signInWithPassword({
    email: $('email').value.trim(), password: $('mdp').value,
  });
  await mostraUtente(error ? `ERREUR  ${error.message}` : 'OK  connecté');
});

$('b-deconnexion').addEventListener('click', async () => {
  await client.auth.signOut();
  await mostraUtente('Déconnecté');
});

// 3. Regole di sicurezza
$('b-regles').addEventListener('click', async () => {
  const righe = [];
  const { data: { user } } = await client.auth.getUser();
  if (!user) return scrivi('r-regles', ['ERREUR  connectez-vous d\'abord (section 2)']);

  const { data: profil } = await client.from('profils').select('nom, role').eq('id', user.id).single();
  righe.push(`OK  profil lisible : ${profil.nom} (${profil.role})`);

  // Cambiare il proprio ruolo deve essere vietato (permesso di colonna).
  const { error: errRuolo } = await client.from('profils').update({ role: 'admin' }).eq('id', user.id);
  righe.push(errRuolo ? 'OK  impossible de changer son propre rôle' : 'ERREUR  le rôle a pu être modifié !');

  // Creare un'uscita: permesso solo a encadrant e admin.
  const { data: idSortie, error: errCrea } = await client.rpc('creer_sortie', {
    p_nom: 'Sortie de test', p_date: new Date().toISOString().slice(0, 10),
  });
  if (profil.role === 'membre') {
    righe.push(errCrea ? 'OK  un membre ne peut pas créer de sortie' : 'ERREUR  un membre a créé une sortie !');
    righe.push('Pour la suite du test : passer ce compte en admin (schema.sql, section 7).');
    return scrivi('r-regles', righe);
  }
  if (errCrea) {
    righe.push(`ERREUR  création : ${errCrea.message}`);
    return scrivi('r-regles', righe);
  }
  righe.push('OK  sortie créée');

  const { data: persone } = await client.from('participants').select('id, nom, organisateur').eq('sortie_id', idSortie);
  righe.push(persone?.length === 1 && persone[0].organisateur
    ? `OK  organisateur ajouté : ${persone[0].nom}` : 'ERREUR  organisateur absent');

  const { data: ospite, error: errOspite } = await client.from('participants')
    .insert({ sortie_id: idSortie, nom: 'Invité sans compte' }).select().single();
  righe.push(errOspite ? `ERREUR  ajout personne : ${errOspite.message}` : 'OK  personne sans compte ajoutée');

  const { error: errAuto } = await client.from('voitures').insert({
    sortie_id: idSortie, conducteur: persone[0].id, passagers: ospite ? [ospite.id] : [], km: 100,
  });
  righe.push(errAuto ? `ERREUR  ajout voiture : ${errAuto.message}` : 'OK  voiture ajoutée');

  const { data: invito } = await client.from('invitations').select('code').eq('sortie_id', idSortie).single();
  righe.push(invito?.code?.length === 36 ? 'OK  code d\'invitation lisible par l\'organisateur' : 'ERREUR  code absent');

  const { error: errCanc } = await client.from('sorties').delete().eq('id', idSortie);
  const { count } = await client.from('voitures').select('*', { count: 'exact', head: true }).eq('sortie_id', idSortie);
  righe.push(!errCanc && count === 0 ? 'OK  sortie supprimée avec ses voitures' : 'ERREUR  suppression');

  scrivi('r-regles', righe);
});
