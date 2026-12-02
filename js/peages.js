// Stima dei pedaggi di un percorso, a partire da:
// - i "passi" dell'itinerario IGN (risorsa bdtopo-pgr), che dicono per ogni
//   tratto se è a pedaggio e chi lo gestisce (ASF, AREA, ESCOTA...);
// - i dati OpenTollData preparati da scripts/peages.js (data/peages.json).
//
// Come funziona, in breve:
// 1. Si cercano i tratti continui a pedaggio del percorso.
// 2. Per ogni tratto: l'INGRESSO è il casello più vicino all'inizio, l'USCITA
//    quello più vicino alla fine, e in mezzo si cercano le BARRIERE sulla
//    carreggiata ("PEAGE DE ...", "... BARRIERE") dove si paga senza uscire.
// 3. Si sommano i prezzi tra caselli consecutivi (tariffe "chiuse").
// Se il percorso usa autostrade di gestori senza dati, o se una coppia di
// caselli non ha tariffa, si dice chiaramente che il pedaggio non è stimato.
// Nessun accesso alla rete qui: tutto è testabile (tests/peages.test.js).

const RAGGIO_TERRA = 6371000; // metri
const RAD = Math.PI / 180;

// Soglie, in metri, scelte provando percorsi reali da Avignon.
const SOGLIA_CASELLO = 1000;  // casello d'ingresso/uscita vicino all'inizio/fine del tratto
const SOGLIA_BARRIERA = 80;   // barriera attraversata dal percorso
const BUCO_MAX = 2000;        // pezzetto "libero" dentro un'autostrada (piazzale) da ignorare
const KM_MIN_NON_COUVERT = 1; // sotto 1 km di un gestore sconosciuto: si ignora (ponti, rampe)

// Distanza approssimata tra due punti [lon, lat] in metri.
// Basta per distanze piccole come quelle di cui abbiamo bisogno.
export function distance(a, b) {
  const dx = (a[0] - b[0]) * Math.cos(((a[1] + b[1]) / 2) * RAD);
  const dy = a[1] - b[1];
  return Math.hypot(dx, dy) * RAD * RAGGIO_TERRA;
}

// Barriera in piena carreggiata (si paga senza uscire dall'autostrada).
export function estBarriere(nom) {
  return /^PEAGE|BARRIERE/.test(nom);
}

// Semplifica la risposta IGN: per ogni passo, punti, distanza (km),
// pedaggio sì/no e gestore.
export function lirePas(reponseIgn) {
  return reponseIgn.portions.flatMap((portion) => portion.steps.map((pas) => ({
    points: pas.geometry.coordinates,
    km: pas.distance,
    peage: pas.attributes?.acces_vehicule_leger === 'A péage',
    gestionnaire: pas.attributes?.cpx_gestionnaire || '',
  })));
}

// Raggruppa i passi in tratti continui a pedaggio.
// Un breve tratto "libero" tra due tratti a pedaggio (meno di BUCO_MAX)
// viene ignorato: di solito è un piazzale mal classificato.
export function troncons(pas) {
  const lista = [];
  let corrente = null;
  let buco = null; // passi liberi in attesa: se dopo torna il pedaggio, li uniamo
  for (const p of pas) {
    if (p.peage) {
      if (corrente && buco && buco.km * 1000 < BUCO_MAX) {
        corrente.points.push(...buco.points);
      } else if (!corrente || buco) {
        corrente = { points: [], km: 0, gestionnaires: {} };
        lista.push(corrente);
      }
      buco = null;
      corrente.points.push(...p.points);
      corrente.km += p.km;
      corrente.gestionnaires[p.gestionnaire] = (corrente.gestionnaires[p.gestionnaire] || 0) + p.km;
    } else if (corrente) {
      buco = buco || { points: [], km: 0 };
      buco.points.push(...p.points);
      buco.km += p.km;
    }
  }
  return lista;
}

// Prepara i dati OpenTollData per la ricerca: stazioni come oggetti.
export function preparerDonnees(brut) {
  return {
    ...brut,
    stations: brut.stations.map(([gestionnaire, nom, lat, lon, type]) => ({
      gestionnaire, nom, point: [lon, lat], type, barriere: estBarriere(nom),
    })),
  };
}

// Casello d'ingresso/uscita (non barriera, sistema chiuso) più vicino a un punto.
function guichetProche(donnees, point) {
  let migliore = null;
  let distMin = SOGLIA_CASELLO;
  for (const s of donnees.stations) {
    if (s.barriere || s.type !== 'close') continue;
    const d = distance(point, s.point);
    if (d < distMin) { distMin = d; migliore = s; }
  }
  return migliore;
}

// Barriere attraversate da un tratto, nell'ordine di percorrenza.
function barrieresTraversees(donnees, points) {
  const trovate = [];
  for (const s of donnees.stations) {
    if (!s.barriere) continue;
    let distMin = Infinity;
    let indice = -1;
    points.forEach((p, i) => {
      const d = distance(p, s.point);
      if (d < distMin) { distMin = d; indice = i; }
    });
    if (distMin < SOGLIA_BARRIERA) trovate.push({ station: s, indice, distMin });
  }
  trovate.sort((a, b) => a.indice - b.indice);
  // Due barriere quasi nello stesso punto (es. due sensi di marcia):
  // si tiene la più vicina al percorso.
  const pulite = [];
  for (const b of trovate) {
    const prec = pulite.at(-1);
    if (prec && b.indice - prec.indice < 5) {
      if (b.distMin < prec.distMin) pulite[pulite.length - 1] = b;
    } else {
      pulite.push(b);
    }
  }
  return pulite.map((b) => b.station);
}

// Prezzo tra due caselli dello stesso gestore (nei due sensi), o null.
function tarif(donnees, a, b) {
  if (a.gestionnaire !== b.gestionnaire) return null;
  const tabella = donnees.ferme[a.gestionnaire] || {};
  return tabella[`${a.nom}|${b.nom}`] ?? tabella[`${b.nom}|${a.nom}`] ?? null;
}

// Stima principale. Restituisce:
// { montant: € oppure null se non stimabile,
//   trajets: [{ de, a, gestionnaire, prix }],
//   nonCouverts: [{ gestionnaire, km }],
//   probleme: testo in francese oppure null }
export function estimerPeages(pas, donnees) {
  const lista = troncons(pas);

  // Km a pedaggio di gestori assenti dai dati (es. ESCOTA sull'A8 e l'A51).
  const kmPerGestore = {};
  for (const t of lista) {
    for (const [g, km] of Object.entries(t.gestionnaires)) kmPerGestore[g] = (kmPerGestore[g] || 0) + km;
  }
  const nonCouverts = Object.entries(kmPerGestore)
    .filter(([g, km]) => g !== '' && !donnees.gestionnaires.includes(g) && km >= KM_MIN_NON_COUVERT)
    .map(([gestionnaire, km]) => ({ gestionnaire, km: Math.round(km) }));

  // Sequenza dei caselli incontrati.
  const eventi = [];
  const aggiungi = (s) => { if (s && eventi.at(-1) !== s) eventi.push(s); };
  for (const t of lista) {
    aggiungi(guichetProche(donnees, t.points[0]));
    barrieresTraversees(donnees, t.points).forEach(aggiungi);
    aggiungi(guichetProche(donnees, t.points.at(-1)));
  }

  // Calcolo dei prezzi tra caselli consecutivi.
  const trajets = [];
  let probleme = null;
  let entree = null;
  for (const s of eventi) {
    if (!entree) { entree = s; continue; }
    const prix = tarif(donnees, entree, s);
    if (prix != null) {
      trajets.push({ de: entree.nom, a: s.nom, gestionnaire: s.gestionnaire, prix });
      // Una barriera chiude un sistema e può aprire il successivo.
      entree = s.barriere ? s : null;
    } else if (entree.barriere) {
      // Dopo una barriera senza tariffa: tratto gratuito, si riparte da qui.
      entree = s;
    } else {
      probleme = `tarif inconnu entre ${entree.nom} et ${s.nom}`;
      entree = s;
    }
  }
  if (entree && !entree.barriere && !probleme) {
    probleme = `sortie d'autoroute non trouvée après ${entree.nom}`;
  }
  // Tratti a pedaggio senza nessun casello riconosciuto.
  if (lista.length > 0 && eventi.length === 0 && nonCouverts.length === 0) {
    probleme = 'péages du trajet non reconnus';
  }

  const somma = trajets.reduce((tot, t) => tot + t.prix, 0);
  const stimabile = !probleme && nonCouverts.length === 0;
  return {
    montant: stimabile ? Math.round(somma * 100) / 100 : null,
    partiel: Math.round(somma * 100) / 100,
    trajets,
    nonCouverts,
    probleme,
  };
}

// Frase da mostrare all'utente sotto il campo "Péages".
export function texteEstimation(r) {
  if (r.montant != null) {
    return r.trajets.length === 0
      ? 'Aucun péage sur ce trajet.'
      : `Péage estimé (à vérifier) : ${r.trajets.map((t) => `${t.de} → ${t.a}`).join(', ')}.`;
  }
  const motivi = r.nonCouverts.map((n) => `${n.gestionnaire} (${n.km} km) non couvert par les données`);
  if (r.probleme) motivi.push(r.probleme);
  return `Péage non estimé, à saisir : ${motivi.join(' ; ')}.`;
}
