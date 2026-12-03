// Regole dell'account (passo 9): controlli dei campi e messaggi di errore
// in francese. Niente pagina né rete qui, così si può provare con i test.
// L'interfaccia sta in compte-ui.js.

export const MDP_MIN = 8;    // lunghezza minima della password (come su Supabase)
export const NOM_MAX = 60;   // lunghezza massima del nome (come in schema.sql)

// Forma minima di un indirizzo e-mail: qualcosa@qualcosa.qualcosa
const FORMA_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Nome visualizzato: restituisce il messaggio di errore, o null se va bene.
export function verifierNom(nom) {
  const n = String(nom ?? '').trim();
  if (!n) return 'Indiquez votre nom (il sera visible par les membres de vos sorties).';
  if (n.length > NOM_MAX) return `Le nom doit faire au plus ${NOM_MAX} caractères.`;
  return null;
}

// Campi di connessione (e del nome, per l'iscrizione).
// Restituisce il messaggio di errore, o null se va bene.
export function verifierChamps({ email, mdp, nom }, inscription = false) {
  if (!FORMA_EMAIL.test(String(email ?? '').trim())) return 'Adresse e-mail invalide.';
  if (inscription) {
    if (String(mdp ?? '').length < MDP_MIN) {
      return `Le mot de passe doit faire au moins ${MDP_MIN} caractères.`;
    }
    return verifierNom(nom);
  }
  if (!mdp) return 'Indiquez votre mot de passe.';
  return null;
}

// Traduce gli errori di Supabase in frasi comprensibili.
// "code" è il codice ufficiale dell'errore (più stabile del testo inglese).
const MESSAGGI = {
  invalid_credentials: 'E-mail ou mot de passe incorrect.',
  user_already_exists: 'Un compte existe déjà avec cette adresse. Utilisez « Se connecter ».',
  email_exists: 'Un compte existe déjà avec cette adresse. Utilisez « Se connecter ».',
  weak_password: `Mot de passe trop faible : au moins ${MDP_MIN} caractères.`,
  email_address_invalid: 'Adresse e-mail refusée. Vérifiez-la.',
  over_request_rate_limit: 'Trop de tentatives. Réessayez dans quelques minutes.',
  over_email_send_rate_limit: 'Trop de tentatives. Réessayez dans quelques minutes.',
  signup_disabled: 'Les inscriptions sont fermées pour le moment.',
};

export function messageErreur(erreur) {
  if (!erreur) return '';
  if (MESSAGGI[erreur.code]) return MESSAGGI[erreur.code];
  // Senza rete fetch fallisce: Supabase lo segnala con stato 0 o "Failed to fetch".
  if (erreur.status === 0 || /fetch|network/i.test(erreur.message ?? '')) {
    return 'Pas de connexion internet. Le mode local reste utilisable.';
  }
  return `Erreur : ${erreur.message ?? 'inconnue'}`;
}
