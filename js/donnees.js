// Gestione dei dati dell'app: struttura, salvataggio nel browser
// (localStorage), export/import JSON e testo del riassunto.
// Nessun accesso alla pagina qui: tutto è testabile (tests/donnees.test.js).

import {
  REGLAGES_DEFAUT, coutVoiture, soldesSortie, remboursements,
  texteRemboursement, formaterEuros,
} from './calcul.js';

// Nome della "cassetta" nel localStorage del browser.
export const CLE_STOCKAGE = 'covoit-caf-avignon';

// Categorie di veicolo con il consumo predefinito (L/100 km), modificabile.
export const CATEGORIES = [
  { id: 'citadine', libelle: 'Citadine', consommation: 5.5 },
  { id: 'compacte', libelle: 'Compacte', consommation: 6 },
  { id: 'berline', libelle: 'Berline / break', consommation: 6.5 },
  { id: 'suv', libelle: 'SUV / monospace', consommation: 7.5 },
  { id: 'utilitaire', libelle: 'Utilitaire / minibus', consommation: 9 },
];

// Tipi di carburante: gli id sono gli stessi del dataset dei prezzi (passo 5).
export const CARBURANTS = [
  { id: 'gazole', libelle: 'Gazole' },
  { id: 'sp95', libelle: 'SP95' },
  { id: 'e10', libelle: 'SP95-E10' },
  { id: 'sp98', libelle: 'SP98' },
  { id: 'e85', libelle: 'E85' },
  { id: 'gplc', libelle: 'GPLc' },
];

// Identificativo unico per uscite e auto.
function nouvelId() {
  return crypto.randomUUID();
}

// Dati di partenza, quando l'app viene aperta la prima volta.
export function etatVide() {
  return {
    version: 1,
    participants: [],
    reglages: { ...REGLAGES_DEFAUT },
    sorties: [],
    sortieCourante: null,
  };
}

export function nouvelleSortie() {
  // Data di oggi in formato AAAA-MM-GG (quello dei campi <input type="date">).
  const oggi = new Date().toISOString().slice(0, 10);
  // arriveeCoord: { lon, lat } quando l'indirizzo è scelto dai suggerimenti IGN
  return { id: nouvelId(), date: oggi, nom: '', arrivee: '', arriveeCoord: null, voitures: [] };
}

export function nouvelleVoiture() {
  const categoria = CATEGORIES[1];
  return {
    id: nouvelId(),
    conducteur: '',
    passagers: [],
    depart: '',
    categorie: categoria.id,
    consommation: categoria.consommation,
    carburant: 'gazole',
    allerRetour: true,
    km: null,            // distanza di sola andata
    prixCarburant: null, // €/litro
    peages: null,        // pedaggi di sola andata in €
    coutManuel: null,    // importo reale (scontrino), facoltativo
    departCoord: null,   // { lon, lat } del punto di partenza, se riconosciuto
    infoAuto: null,      // spiegazioni dell'ultimo calcolo automatico
  };
}

// Legge un numero scritto da una persona: accetta "1,85" e "1.85".
// Restituisce null se il campo è vuoto o non è un numero valido.
export function lireNombre(testo) {
  const pulito = String(testo ?? '').trim().replace(',', '.');
  if (pulito === '') return null;
  const n = Number(pulito);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// Mostra un numero alla francese per riempire un campo: 1.85 -> "1,85".
export function ecrireNombre(n) {
  return n == null ? '' : String(n).replace('.', ',');
}

// Un'auto si può calcolare se ha un autista e, in alternativa,
// un importo reale oppure km + consumo + prezzo del carburante.
export function voitureComplete(v) {
  if (!v.conducteur) return false;
  if (v.coutManuel != null) return true;
  // Pedaggio non stimabile automaticamente e non ancora inserito a mano:
  // meglio non calcolare che dimenticare i pedaggi.
  if (v.infoAuto?.peagesOk === false && v.peages == null) return false;
  return v.km != null && v.consommation != null && v.prixCarburant != null;
}

// Le auto di un'uscita che si possono calcolare.
export function voituresCompletes(sortie) {
  return sortie.voitures.filter(voitureComplete);
}

// Saldi di un'uscita contando solo le auto complete.
export function soldesSortieComplete(sortie, reglages) {
  return soldesSortie({ voitures: voituresCompletes(sortie) }, reglages);
}

// Persone presenti più di una volta nella stessa uscita (errore di inserimento).
export function personnesEnDouble(sortie) {
  const viste = new Set();
  const doppie = new Set();
  for (const v of sortie.voitures) {
    for (const nome of [v.conducteur, ...v.passagers].filter(Boolean)) {
      if (viste.has(nome)) doppie.add(nome);
      viste.add(nome);
    }
  }
  return [...doppie];
}

// "2027-01-12" -> "12/01/2027"
export function formaterDate(iso) {
  if (!iso) return '';
  const [a, m, g] = iso.split('-');
  return `${g}/${m}/${a}`;
}

// Testo da incollare su WhatsApp per un'uscita.
export function texteResume(sortie, reglages) {
  const righe = [];
  const titolo = sortie.nom || 'Sortie';
  righe.push(`Covoit CAF Avignon - ${titolo} (${formaterDate(sortie.date)})`);
  if (sortie.arrivee) righe.push(`Arrivée : ${sortie.arrivee}`);

  for (const v of voituresCompletes(sortie)) {
    const persone = [v.conducteur, ...v.passagers].join(', ');
    righe.push('');
    righe.push(`Voiture de ${v.conducteur} (${persone}) : ${formaterEuros(coutVoiture(v, reglages))}`);
    if (v.coutManuel != null) {
      righe.push('  montant réel saisi');
    } else {
      const tragitto = v.allerRetour ? 'aller-retour' : 'aller simple';
      righe.push(`  ${ecrireNombre(v.km)} km (${tragitto}), ${ecrireNombre(v.consommation)} L/100 km, `
        + `${ecrireNombre(v.prixCarburant)} €/L, péages ${formaterEuros(Math.round((v.peages || 0) * 100))}`);
    }
  }

  righe.push('');
  righe.push(reglages.conducteurPaie
    ? 'Le conducteur paie sa part.'
    : 'Le conducteur ne paie pas sa part.');

  const lista = remboursements(soldesSortieComplete(sortie, reglages));
  righe.push('');
  if (lista.length === 0) {
    righe.push('Aucun remboursement.');
  } else {
    righe.push('Remboursements :');
    for (const r of lista) righe.push(`- ${texteRemboursement(r)}`);
  }
  return righe.join('\n');
}

// Controlla che un file importato abbia la forma giusta.
// Restituisce i dati puliti, oppure lancia un errore con un messaggio in francese.
export function validerImport(dati) {
  const ok = dati && typeof dati === 'object'
    && Array.isArray(dati.participants)
    && Array.isArray(dati.sorties)
    && dati.sorties.every((s) => s && Array.isArray(s.voitures));
  if (!ok) throw new Error('Ce fichier ne contient pas des données Covoit CAF valides.');
  return {
    ...etatVide(),
    ...dati,
    // Le impostazioni mancanti prendono il valore di default.
    reglages: { ...REGLAGES_DEFAUT, ...dati.reglages },
  };
}

// Lettura e scrittura nel browser. "stockage" è di solito window.localStorage.
export function charger(stockage) {
  try {
    const testo = stockage.getItem(CLE_STOCKAGE);
    return testo ? validerImport(JSON.parse(testo)) : etatVide();
  } catch {
    // Dati rovinati: si riparte da zero invece di bloccare l'app.
    return etatVide();
  }
}

export function sauver(stockage, etat) {
  stockage.setItem(CLE_STOCKAGE, JSON.stringify(etat));
}
