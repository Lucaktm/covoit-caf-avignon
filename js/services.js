// Chiamate ai servizi gratuiti in rete (verificati al passo 2, vedi SPEC.md).
// Se la rete non c'è, queste funzioni lanciano un errore: l'app lo mostra
// e si continua a inserire i valori a mano.

import { lirePas, preparerDonnees, estimerPeages } from './peages.js';

export const SIMULATEUR_PEAGES = 'https://www.autoroutes.fr/fr/itineraires.htm';

// Scarica un indirizzo e restituisce il JSON. Si arrende dopo 20 secondi.
async function telecharger(url) {
  const risposta = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!risposta.ok) throw new Error(`HTTP ${risposta.status}`);
  return risposta.json();
}

// ---------- Indirizzi (Géoplateforme IGN) ----------

// Suggerimenti mentre si scrive un indirizzo.
// Restituisce [{ libelle: 'Place de l'Horloge, 84000 Avignon', lon, lat }].
export async function suggererAdresses(testo) {
  const url = 'https://data.geopf.fr/geocodage/completion/?text='
    + encodeURIComponent(testo) + '&maximumResponses=5';
  const dati = await telecharger(url);
  return dati.results.map((r) => ({ libelle: r.fulltext, lon: r.x, lat: r.y }));
}

// ---------- Itinerario e pedaggi (Géoplateforme IGN + OpenTollData) ----------

// I dati dei pedaggi si scaricano una volta sola, al primo calcolo.
let donneesPeages = null;
async function chargerPeages() {
  if (!donneesPeages) donneesPeages = preparerDonnees(await telecharger('data/peages.json'));
  return donneesPeages;
}

// Distanza (km) e stima dei pedaggi tra due punti { lon, lat }.
// La risorsa "bdtopo-pgr" dice per ogni tratto se è a pedaggio e chi lo gestisce.
export async function calculerItineraire(depart, arrivee) {
  const parametri = new URLSearchParams({
    resource: 'bdtopo-pgr',
    profile: 'car',
    optimization: 'fastest',
    start: `${depart.lon},${depart.lat}`,
    end: `${arrivee.lon},${arrivee.lat}`,
    geometryFormat: 'geojson',
    distanceUnit: 'kilometer',
    getSteps: 'true',
    waysAttributes: 'acces_vehicule_leger|cpx_gestionnaire',
  });
  const [itineraire, peages] = await Promise.all([
    telecharger(`https://data.geopf.fr/navigation/itineraire?${parametri}`),
    chargerPeages(),
  ]);
  return {
    km: Math.round(itineraire.distance * 10) / 10,
    peages: estimerPeages(lirePas(itineraire), peages),
  };
}

// ---------- Prezzi dei carburanti (data.economie.gouv.fr) ----------

// I prezzi più vecchi di così vengono ignorati (stazione chiusa o dato fermo).
const GIORNI_MAX = 15;

// Calcola media, numero di stazioni e date di aggiornamento da una lista
// di stazioni del dataset. Separata dalla rete per poterla testare.
export function moyennePrix(stations, carburant, oggi = new Date()) {
  const limite = new Date(oggi.getTime() - GIORNI_MAX * 24 * 3600 * 1000);
  const valide = stations
    .map((s) => ({ prix: s[`${carburant}_prix`], maj: s[`${carburant}_maj`] }))
    .filter((s) => s.prix != null && s.maj && new Date(s.maj) >= limite);
  if (valide.length === 0) return null;
  const date = valide.map((s) => s.maj.slice(0, 10)).sort();
  const somma = valide.reduce((tot, s) => tot + s.prix, 0);
  return {
    prix: Math.round((somma / valide.length) * 1000) / 1000, // al millesimo, come alla pompa
    stations: valide.length,
    majMin: date[0],
    majMax: date.at(-1),
  };
}

// Prezzo medio di un carburante nelle stazioni entro "rayonKm" da un punto.
export async function prixCarburant(point, carburant, rayonKm) {
  const parametri = new URLSearchParams({
    where: `within_distance(geom, geom'POINT(${point.lon} ${point.lat})', ${rayonKm}km)`,
    select: `${carburant}_prix,${carburant}_maj`,
    limit: '100',
  });
  const url = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/'
    + 'prix-des-carburants-en-france-flux-instantane-v2/records?' + parametri;
  const dati = await telecharger(url);
  return moyennePrix(dati.results, carburant);
}
