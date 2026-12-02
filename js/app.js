// Interfaccia dell'app: legge i dati, li mostra nella pagina e reagisce
// ai clic e alla digitazione. I conti veri li fa calcul.js.

import {
  coutVoiture, soldesCumules, remboursements, texteRemboursement, formaterEuros,
} from './calcul.js';
import {
  CATEGORIES, CARBURANTS, charger, sauver, nouvelleSortie, nouvelleVoiture,
  lireNombre, ecrireNombre, voitureComplete, voituresCompletes,
  soldesSortieComplete, personnesEnDouble, formaterDate, texteResume, validerImport,
} from './donnees.js';
import { suggererAdresses, calculerItineraire, prixCarburant, SIMULATEUR_PEAGES } from './services.js';
import { texteEstimation } from './peages.js';

// Tutti i dati dell'app. Ogni modifica passa da "enregistrer()".
let etat = charger(localStorage);

// Indirizzi suggeriti dall'IGN: testo mostrato -> { lon, lat }.
// Serve a sapere se l'indirizzo scritto è stato scelto dalla lista.
const suggestions = new Map();

// Campi numerici delle auto (letti con lireNombre).
const CHAMPS_NOMBRES = ['consommation', 'km', 'prixCarburant', 'peages', 'coutManuel'];

const contenu = document.getElementById('contenu');
const message = document.getElementById('message');

// ---------- Piccoli aiuti ----------

// Protegge il testo inserito dagli utenti prima di metterlo nell'HTML
// (un nome come "<b>" deve apparire così com'è, non diventare grassetto).
function echapper(testo) {
  return String(testo ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

function enregistrer() {
  sauver(localStorage, etat);
}

// Messaggio letto anche dai lettori di schermo (zona "aria-live").
function annoncer(testo) {
  message.textContent = testo;
}

function sortieCourante() {
  return etat.sorties.find((s) => s.id === etat.sortieCourante) || null;
}

function trouverVoiture(id) {
  return sortieCourante()?.voitures.find((v) => v.id === id);
}

function options(lista, scelto) {
  return lista.map((o) => `<option value="${echapper(o.id)}"${o.id === scelto ? ' selected' : ''}>`
    + `${echapper(o.libelle)}</option>`).join('');
}

function texteEtatAdresse(coord) {
  return coord
    ? 'Adresse reconnue : calcul automatique possible.'
    : 'Tapez l\'adresse puis choisissez-la dans la liste pour le calcul automatique.';
}

// Campo indirizzo con suggerimenti (<datalist>: lista nativa del browser,
// utilizzabile da tastiera e dai lettori di schermo).
function htmlAdresse(id, libelle, valore, coord, attributi) {
  return `
    <p><label for="${id}">${libelle}</label>
      <span class="aide" id="${id}-etat">${texteEtatAdresse(coord)}</span>
      <input id="${id}" type="text" list="${id}-liste" autocomplete="off" aria-describedby="${id}-etat"
        ${attributi} value="${echapper(valore)}">
      <datalist id="${id}-liste"></datalist></p>`;
}

// ---------- Costruzione della pagina ----------

function htmlParticipants() {
  const lista = etat.participants.length === 0
    ? '<p>Aucun participant pour l\'instant.</p>'
    : `<ul class="liste-noms">${etat.participants.map((nome, i) => `
        <li>${echapper(nome)}
          <button type="button" class="petit" data-action="supprimer-participant" data-index="${i}"
            id="suppr-part-${i}" aria-label="Supprimer ${echapper(nome)}">Supprimer</button>
        </li>`).join('')}</ul>`;
  return `
    <section aria-labelledby="titre-participants">
      <h2 id="titre-participants">1. Participants</h2>
      <form id="form-participant" class="ligne">
        <label for="nouveau-participant">Nom</label>
        <input id="nouveau-participant" type="text" autocomplete="off" required>
        <button type="submit">Ajouter</button>
      </form>
      ${lista}
    </section>`;
}

function htmlSortie() {
  const s = sortieCourante();
  const choix = etat.sorties.length === 0 ? '' : `
    <p>
      <label for="choix-sortie">Sortie affichée</label>
      <select id="choix-sortie">
        ${etat.sorties.map((x) => `<option value="${x.id}"${x.id === etat.sortieCourante ? ' selected' : ''}>`
          + `${echapper(formaterDate(x.date))} - ${echapper(x.nom || 'Sans nom')}</option>`).join('')}
      </select>
    </p>`;
  const champs = !s ? '<p>Créez une sortie pour commencer.</p>' : `
    <p><label for="sortie-nom">Nom de la sortie</label>
      <input id="sortie-nom" type="text" data-sortie-champ="nom" value="${echapper(s.nom)}"></p>
    <p><label for="sortie-date">Date</label>
      <input id="sortie-date" type="date" data-sortie-champ="date" value="${echapper(s.date)}"></p>
    ${htmlAdresse('sortie-arrivee', 'Lieu d\'arrivée', s.arrivee, s.arriveeCoord, 'data-sortie-champ="arrivee"')}`;
  return `
    <section aria-labelledby="titre-sortie">
      <h2 id="titre-sortie">2. Sortie</h2>
      ${choix}
      <p class="boutons">
        <button type="button" id="btn-nouvelle-sortie" data-action="nouvelle-sortie">Nouvelle sortie</button>
        ${s ? '<button type="button" id="btn-suppr-sortie" class="danger" data-action="supprimer-sortie">Supprimer cette sortie</button>' : ''}
      </p>
      ${champs}
    </section>`;
}

function htmlVoiture(v, numero, s) {
  const p = (champ) => `v-${v.id}-${champ}`; // id unico di ogni campo
  const info = v.infoAuto || {}; // spiegazioni dell'ultimo calcolo automatico
  // Persone già occupate in un'altra auto della stessa uscita.
  const altrove = new Set(s.voitures.filter((x) => x.id !== v.id)
    .flatMap((x) => [x.conducteur, ...x.passagers]));

  const conducteurs = [{ id: '', libelle: '- Choisir -' },
    ...etat.participants.map((n) => ({ id: n, libelle: n }))];

  const passagers = etat.participants.filter((n) => n !== v.conducteur).map((nome) => {
    const i = etat.participants.indexOf(nome);
    const occupato = altrove.has(nome);
    return `<li><input type="checkbox" id="${p(`pass-${i}`)}" data-voiture="${v.id}" data-passager="${echapper(nome)}"
        ${v.passagers.includes(nome) ? 'checked' : ''} ${occupato && !v.passagers.includes(nome) ? 'disabled' : ''}>
      <label for="${p(`pass-${i}`)}">${echapper(nome)}${occupato ? ' (autre voiture)' : ''}</label></li>`;
  }).join('');

  // "aide" è HTML già protetto (può contenere un link).
  const nombre = (champ, libelle, aide = '') => `
    <p><label for="${p(champ)}">${libelle}</label>
      ${aide ? `<span class="aide" id="${p(champ)}-aide">${aide}</span>` : ''}
      <input id="${p(champ)}" type="text" inputmode="decimal" data-voiture="${v.id}" data-champ="${champ}"
        value="${echapper(ecrireNombre(v[champ]))}" ${aide ? `aria-describedby="${p(champ)}-aide"` : ''}></p>`;

  return `
    <fieldset class="voiture">
      <legend>Voiture ${numero}</legend>
      <p><label for="${p('conducteur')}">Conducteur</label>
        <select id="${p('conducteur')}" data-voiture="${v.id}" data-champ="conducteur">${options(conducteurs, v.conducteur)}</select></p>
      <fieldset class="sous-groupe"><legend>Passagers</legend>
        ${passagers ? `<ul class="cases">${passagers}</ul>` : '<p>Ajoutez des participants.</p>'}
      </fieldset>
      ${htmlAdresse(p('depart'), 'Point de départ', v.depart, v.departCoord, `data-voiture="${v.id}" data-champ="depart"`)}
      <p><label for="${p('categorie')}">Catégorie de véhicule</label>
        <select id="${p('categorie')}" data-voiture="${v.id}" data-champ="categorie">${options(CATEGORIES, v.categorie)}</select></p>
      ${nombre('consommation', 'Consommation (L/100 km)')}
      <p><label for="${p('carburant')}">Carburant</label>
        <select id="${p('carburant')}" data-voiture="${v.id}" data-champ="carburant">${options(CARBURANTS, v.carburant)}</select></p>
      <p class="case"><input type="checkbox" id="${p('allerRetour')}" data-voiture="${v.id}" data-champ="allerRetour" ${v.allerRetour ? 'checked' : ''}>
        <label for="${p('allerRetour')}">Aller-retour</label></p>
      <p><button type="button" id="${p('auto')}" data-action="calcul-auto" data-voiture="${v.id}">
        Calcul automatique</button>
        <span class="aide">Distance, prix moyen du carburant et péages. Tout reste modifiable.</span></p>
      ${nombre('km', 'Distance aller (km)', echapper(info.km || ''))}
      ${nombre('prixCarburant', 'Prix du carburant (€/L)', echapper(info.prix || ''))}
      ${nombre('peages', 'Péages aller (€)', info.peages
        ? `${echapper(info.peages)} <a href="${SIMULATEUR_PEAGES}" target="_blank" rel="noopener">Vérifier sur autoroutes.fr</a>`
        : '')}
      ${nombre('coutManuel', 'Montant réel total (€)', 'Facultatif : remplace le calcul (ex. ticket de caisse).')}
      <p class="cout" data-cout-voiture="${v.id}" aria-live="polite">${htmlCout(v)}</p>
      <button type="button" class="danger" id="${p('suppr')}" data-action="supprimer-voiture" data-voiture="${v.id}">
        Supprimer la voiture ${numero}</button>
    </fieldset>`;
}

function htmlCout(v) {
  return voitureComplete(v)
    ? `Coût de la voiture : <strong>${formaterEuros(coutVoiture(v, etat.reglages))}</strong>`
    : 'Coût : à compléter (conducteur, distance, consommation, prix et péages, ou montant réel).';
}

function htmlVoitures() {
  const s = sortieCourante();
  if (!s) return '';
  return `
    <section aria-labelledby="titre-voitures">
      <h2 id="titre-voitures">3. Voitures</h2>
      ${s.voitures.map((v, i) => htmlVoiture(v, i + 1, s)).join('')}
      <button type="button" id="btn-ajout-voiture" data-action="ajouter-voiture">Ajouter une voiture</button>
    </section>`;
}

// Tabella "chi ha pagato, quanto doveva, saldo" + lista dei rimborsi.
function htmlTableauSoldes(soldes, payes) {
  const nomi = Object.keys(soldes).sort((a, b) => a.localeCompare(b));
  const righe = nomi.map((nome) => {
    const saldo = soldes[nome];
    const quota = (payes[nome] || 0) - saldo;
    const stato = saldo > 0 ? `reçoit ${formaterEuros(saldo)}`
      : saldo < 0 ? `doit ${formaterEuros(-saldo)}` : 'à jour';
    return `<tr><th scope="row">${echapper(nome)}</th><td>${formaterEuros(quota)}</td><td>${stato}</td></tr>`;
  }).join('');
  const lista = remboursements(soldes);
  return `
    <table>
      <thead><tr><th scope="col">Personne</th><th scope="col">Part</th><th scope="col">Solde</th></tr></thead>
      <tbody>${righe}</tbody>
    </table>
    <h3>Remboursements</h3>
    ${lista.length === 0 ? '<p>Aucun remboursement.</p>'
      : `<ul>${lista.map((r) => `<li>${echapper(texteRemboursement(r))}</li>`).join('')}</ul>`}`;
}

// Quanto ha anticipato ogni autista (somma dei costi delle sue auto).
function payesPar(voitures) {
  const payes = {};
  for (const v of voitures) {
    payes[v.conducteur] = (payes[v.conducteur] || 0) + coutVoiture(v, etat.reglages);
  }
  return payes;
}

function htmlResultats() {
  const s = sortieCourante();
  if (!s) return '';
  const complete = voituresCompletes(s);
  const avvisi = [];
  const incomplete = s.voitures.length - complete.length;
  if (incomplete > 0) avvisi.push(`${incomplete} voiture(s) incomplète(s), non comptée(s).`);
  const doppie = personnesEnDouble(s);
  if (doppie.length > 0) avvisi.push(`Présent(s) dans plusieurs voitures : ${doppie.join(', ')}.`);

  const corpo = complete.length === 0
    ? '<p>Complétez au moins une voiture pour voir le calcul.</p>'
    : htmlTableauSoldes(soldesSortieComplete(s, etat.reglages), payesPar(complete))
      + '<p><button type="button" id="btn-copier" data-action="copier">Copier le résumé</button></p>'
      + '<div id="zone-copie"></div>';

  return `
    <h2 id="titre-resultats">4. Résultats de la sortie</h2>
    ${avvisi.map((a) => `<p class="alerte">${echapper(a)}</p>`).join('')}
    ${corpo}`;
}

function htmlBilan() {
  if (etat.sorties.length < 2) return '';
  const sorties = etat.sorties.map((s) => ({ voitures: voituresCompletes(s) }));
  const soldes = soldesCumules(sorties, etat.reglages);
  const payes = payesPar(sorties.flatMap((s) => s.voitures));
  return `
    <h2 id="titre-bilan">5. Bilan de toutes les sorties</h2>
    <p>Soldes cumulés sur ${etat.sorties.length} sorties, en supposant qu'aucun remboursement n'a encore été fait.</p>
    ${htmlTableauSoldes(soldes, payes)}`;
}

function htmlReglages() {
  const r = etat.reglages;
  return `
    <section aria-labelledby="titre-reglages">
      <h2 id="titre-reglages">Réglages du club</h2>
      <p class="case"><input type="checkbox" id="reg-conducteur" data-reglage="conducteurPaie" ${r.conducteurPaie ? 'checked' : ''}>
        <label for="reg-conducteur">Le conducteur paie sa part</label></p>
      <p><label for="reg-usure">Indemnité d'usure (€/km)</label>
        <input id="reg-usure" type="text" inputmode="decimal" data-reglage="indemniteKm" value="${ecrireNombre(r.indemniteKm)}"></p>
      <p><label for="reg-rayon">Rayon de recherche des stations (km)</label>
        <input id="reg-rayon" type="text" inputmode="decimal" data-reglage="rayonKm" value="${ecrireNombre(r.rayonKm)}"></p>
    </section>`;
}

function htmlDonnees() {
  return `
    <section aria-labelledby="titre-donnees">
      <h2 id="titre-donnees">Sauvegarde</h2>
      <p>Les données restent dans ce navigateur. Exportez-les pour les garder ou les transférer.</p>
      <p class="boutons">
        <button type="button" id="btn-export" data-action="exporter">Exporter (JSON)</button>
        <input type="file" id="fichier-import" accept="application/json,.json" class="visuellement-cache">
        <label class="bouton" for="fichier-import">Importer (JSON)</label>
      </p>
    </section>`;
}

// Ricostruisce tutta la pagina, rimettendo il cursore dove si trovava.
function rendre() {
  const focusId = document.activeElement?.id;
  contenu.innerHTML = htmlParticipants() + htmlSortie() + htmlVoitures()
    + '<section id="resultats" aria-labelledby="titre-resultats"></section>'
    + '<section id="bilan" aria-labelledby="titre-bilan"></section>'
    + htmlReglages() + htmlDonnees();
  rendreResultats();
  if (focusId) document.getElementById(focusId)?.focus();
}

// Aggiorna solo costi e risultati (mentre si digita, senza toccare i campi).
function rendreResultats() {
  for (const zona of contenu.querySelectorAll('[data-cout-voiture]')) {
    const v = trouverVoiture(zona.dataset.coutVoiture);
    if (v) zona.innerHTML = htmlCout(v);
  }
  document.getElementById('resultats').innerHTML = htmlResultats();
  document.getElementById('bilan').innerHTML = htmlBilan();
}

// ---------- Reazioni alle azioni dell'utente ----------

// Applica il valore di un campo ai dati. Restituisce true se serve
// ricostruire tutta la pagina (liste, scelte che cambiano altri campi).
function appliquerChamp(el) {
  const s = sortieCourante();

  if (el.dataset.sortieChamp && s) {
    s[el.dataset.sortieChamp] = el.value;
    if (el.dataset.sortieChamp === 'arrivee') s.arriveeCoord = coordAdresse(el);
    return false;
  }

  if (el.dataset.reglage) {
    const nome = el.dataset.reglage;
    if (el.type === 'checkbox') {
      etat.reglages[nome] = el.checked;
      return false;
    }
    etat.reglages[nome] = lireNombre(el.value) ?? 0;
    el.setAttribute('aria-invalid', String(el.value.trim() !== '' && lireNombre(el.value) == null));
    return false;
  }

  const v = el.dataset.voiture && trouverVoiture(el.dataset.voiture);
  if (!v) return false;

  if (el.dataset.passager) {
    const nome = el.dataset.passager;
    v.passagers = el.checked
      ? [...v.passagers, nome]
      : v.passagers.filter((n) => n !== nome);
    return true;
  }

  const champ = el.dataset.champ;
  if (CHAMPS_NOMBRES.includes(champ)) {
    v[champ] = lireNombre(el.value);
    // Segnala un valore non valido (es. "abc") senza cancellarlo.
    el.setAttribute('aria-invalid', String(el.value.trim() !== '' && v[champ] == null));
    return false;
  }
  if (champ === 'allerRetour') {
    v.allerRetour = el.checked;
    return false;
  }
  if (champ === 'categorie') {
    v.categorie = el.value;
    v.consommation = CATEGORIES.find((c) => c.id === el.value).consommation;
    return true;
  }
  if (champ === 'conducteur') {
    v.conducteur = el.value;
    v.passagers = v.passagers.filter((n) => n !== el.value); // non può essere anche passeggero
    return true;
  }
  if (champ === 'depart') {
    v.depart = el.value;
    v.departCoord = coordAdresse(el);
    return false;
  }
  if (champ === 'carburant') {
    v.carburant = el.value;
    // Il prezzo calcolato era per l'altro carburante: avvisiamo.
    if (v.infoAuto?.prix) {
      v.infoAuto.prix = 'Carburant modifié : relancez le calcul automatique ou corrigez le prix.';
      return true;
    }
    return false;
  }
  return false;
}

// Coordinate dell'indirizzo scritto in un campo, se scelto tra i suggerimenti.
// Aggiorna anche la frase sotto il campo ("Adresse reconnue...").
function coordAdresse(el) {
  const coord = suggestions.get(el.value) ?? null;
  const etatEl = document.getElementById(`${el.id}-etat`);
  if (etatEl) etatEl.textContent = texteEtatAdresse(coord);
  return coord;
}

// Chiede i suggerimenti all'IGN poco dopo che si smette di scrivere
// (300 ms), per non fare una richiesta a ogni lettera.
let minuteurAdresse = null;
function chercherAdresses(el) {
  clearTimeout(minuteurAdresse);
  const testo = el.value.trim();
  if (testo.length < 3 || suggestions.has(el.value)) return;
  minuteurAdresse = setTimeout(async () => {
    try {
      const lista = await suggererAdresses(testo);
      lista.forEach((a) => suggestions.set(a.libelle, { lon: a.lon, lat: a.lat }));
      const datalist = document.getElementById(el.getAttribute('list'));
      if (datalist) {
        datalist.innerHTML = lista.map((a) => `<option value="${echapper(a.libelle)}"></option>`).join('');
      }
    } catch {
      // Rete assente: niente suggerimenti, si può comunque scrivere a mano.
    }
  }, 300);
}

// ---------- Calcolo automatico di un'auto ----------

function texteDates(min, max) {
  return min === max ? `le ${formaterDate(min)}` : `entre le ${formaterDate(min)} et le ${formaterDate(max)}`;
}

async function calculAuto(v) {
  const s = sortieCourante();
  if (!v.departCoord || !s.arriveeCoord) {
    annoncer('Calcul automatique : choisissez dans les listes le point de départ de la voiture '
      + 'et le lieu d\'arrivée de la sortie.');
    return;
  }
  if (!navigator.onLine) {
    annoncer('Pas de connexion : saisissez la distance, le prix et les péages à la main.');
    return;
  }
  annoncer('Calcul en cours…');
  const rayon = etat.reglages.rayonKm || 10;
  const carburant = CARBURANTS.find((c) => c.id === v.carburant).libelle;

  // Le due richieste partono insieme; se una fallisce, l'altra vale comunque.
  const [itineraire, prix] = await Promise.allSettled([
    calculerItineraire(v.departCoord, s.arriveeCoord),
    prixCarburant(v.departCoord, v.carburant, rayon),
  ]);

  const info = {};
  if (itineraire.status === 'fulfilled') {
    const { km, peages } = itineraire.value;
    v.km = km;
    info.km = `Calculé : ${ecrireNombre(km)} km (itinéraire IGN, trajet aller).`;
    // Se il pedaggio non è stimabile il campo resta vuoto, da riempire a mano.
    v.peages = peages.montant;
    info.peages = texteEstimation(peages);
    info.peagesOk = peages.montant != null;
  } else {
    info.km = 'Itinéraire indisponible : saisissez la distance.';
  }
  if (prix.status === 'fulfilled' && prix.value) {
    const r = prix.value;
    v.prixCarburant = r.prix;
    info.prix = `Calculé : moyenne ${carburant} de ${r.stations} station(s) à moins de ${rayon} km, `
      + `prix mis à jour ${texteDates(r.majMin, r.majMax)}.`;
  } else if (prix.status === 'fulfilled') {
    info.prix = `Aucun prix ${carburant} récent à moins de ${rayon} km : saisissez le prix ou augmentez le rayon.`;
  } else {
    info.prix = 'Prix des carburants indisponible : saisissez le prix.';
  }
  v.infoAuto = info;
  enregistrer();
  rendre();
  annoncer(voitureComplete(v)
    ? `Calcul terminé : ${formaterEuros(coutVoiture(v, etat.reglages))} pour cette voiture.`
    : 'Calcul terminé : certaines valeurs restent à saisir.');
}

// Mentre si digita: aggiorna dati e risultati.
contenu.addEventListener('input', (e) => {
  if (e.target.type === 'checkbox' || e.target.tagName === 'SELECT') return;
  if (e.target.hasAttribute('list')) chercherAdresses(e.target);
  appliquerChamp(e.target);
  enregistrer();
  rendreResultats();
});

// Caselle, menu a tendina e fine della digitazione in un campo testo.
contenu.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'choix-sortie') {
    etat.sortieCourante = el.value;
    enregistrer();
    rendre();
    return;
  }
  if (el.id === 'fichier-import') {
    importer(el.files[0]);
    return;
  }
  const ricostruire = appliquerChamp(el);
  enregistrer();
  // Il nome e la data dell'uscita compaiono nel menu "Sortie affichée".
  if (ricostruire || el.dataset.sortieChamp) rendre();
  else rendreResultats();
});

contenu.addEventListener('submit', (e) => {
  if (e.target.id !== 'form-participant') return;
  e.preventDefault();
  const campo = document.getElementById('nouveau-participant');
  const nome = campo.value.trim();
  if (!nome) return;
  if (etat.participants.includes(nome)) {
    annoncer(`${nome} est déjà dans la liste.`);
    return;
  }
  etat.participants.push(nome);
  enregistrer();
  rendre();
  document.getElementById('nouveau-participant').focus();
  annoncer(`${nome} ajouté(e).`);
});

contenu.addEventListener('click', (e) => {
  const bottone = e.target.closest('[data-action]');
  if (!bottone) return;
  const s = sortieCourante();

  switch (bottone.dataset.action) {
    case 'supprimer-participant': {
      const nome = etat.participants[Number(bottone.dataset.index)];
      const usato = etat.sorties.some((x) => x.voitures.some(
        (v) => v.conducteur === nome || v.passagers.includes(nome)));
      if (usato) {
        annoncer(`${nome} participe à une sortie : retirez-le/la d'abord des voitures.`);
        return;
      }
      etat.participants = etat.participants.filter((n) => n !== nome);
      annoncer(`${nome} supprimé(e).`);
      break;
    }
    case 'nouvelle-sortie': {
      const nuova = nouvelleSortie();
      etat.sorties.push(nuova);
      etat.sortieCourante = nuova.id;
      enregistrer();
      rendre();
      document.getElementById('sortie-nom').focus();
      annoncer('Nouvelle sortie créée.');
      return;
    }
    case 'supprimer-sortie':
      if (!s || !confirm(`Supprimer la sortie « ${s.nom || 'Sans nom'} » ?`)) return;
      etat.sorties = etat.sorties.filter((x) => x.id !== s.id);
      etat.sortieCourante = etat.sorties.at(-1)?.id ?? null;
      annoncer('Sortie supprimée.');
      break;
    case 'ajouter-voiture':
      s.voitures.push(nouvelleVoiture());
      annoncer(`Voiture ${s.voitures.length} ajoutée.`);
      break;
    case 'supprimer-voiture':
      s.voitures = s.voitures.filter((v) => v.id !== bottone.dataset.voiture);
      annoncer('Voiture supprimée.');
      break;
    case 'calcul-auto':
      calculAuto(trouverVoiture(bottone.dataset.voiture));
      return;
    case 'copier':
      copierResume();
      return;
    case 'exporter':
      exporter();
      return;
    default:
      return;
  }
  enregistrer();
  rendre();
});

// ---------- Copia, export, import ----------

async function copierResume() {
  const testo = texteResume(sortieCourante(), etat.reglages);
  try {
    await navigator.clipboard.writeText(testo);
    annoncer('Résumé copié : collez-le dans WhatsApp.');
  } catch {
    // Copia automatica non permessa: mostriamo il testo da copiare a mano.
    const zona = document.getElementById('zone-copie');
    zona.innerHTML = '<label for="texte-resume">Résumé à copier</label><textarea id="texte-resume" rows="10"></textarea>';
    const area = document.getElementById('texte-resume');
    area.value = testo;
    area.select();
    area.focus();
    annoncer('Copie automatique impossible : sélectionnez le texte et copiez-le.');
  }
}

function exporter() {
  const blob = new Blob([JSON.stringify(etat, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `covoit-caf-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  annoncer('Fichier exporté.');
}

async function importer(file) {
  if (!file) return;
  try {
    const dati = validerImport(JSON.parse(await file.text()));
    if (!confirm('Remplacer toutes les données actuelles par celles du fichier ?')) return;
    etat = dati;
    enregistrer();
    rendre();
    annoncer('Données importées.');
  } catch (err) {
    annoncer(err instanceof SyntaxError ? 'Fichier illisible (JSON invalide).' : err.message);
  }
}

rendre();
