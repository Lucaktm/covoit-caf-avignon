// Logica di calcolo delle spese di car sharing.
// Questo file NON tocca l'interfaccia: riceve dati e restituisce risultati.
// Così si può testare da solo (vedi tests/calcul.test.js).
//
// Regola d'oro: tutti gli importi sono gestiti in CENTESIMI interi
// (es. 12,34 € = 1234). I numeri decimali in JavaScript fanno piccoli errori
// (0.1 + 0.2 = 0.30000000000000004), gli interi no.

// Impostazioni del club di default (SPEC, funzionalità 5).
export const REGLAGES_DEFAUT = {
  conducteurPaie: true,  // l'autista paga anche lui la sua quota
  indemniteKm: 0,        // indennità di usura in €/km
  rayonKm: 10,           // raggio di ricerca delle stazioni (usato altrove)
};

// Converte euro (anche decimali) in centesimi interi, arrotondando.
export function enCentimes(euros) {
  return Math.round(euros * 100);
}

// Mostra dei centesimi in formato francese: 1234 -> "12,34 €".
export function formaterEuros(centimes) {
  const segno = centimes < 0 ? '-' : '';
  const assoluto = Math.abs(centimes);
  const euro = Math.floor(assoluto / 100);
  const cent = String(assoluto % 100).padStart(2, '0');
  return `${segno}${euro},${cent} €`;
}

// Costo totale di un'auto, in centesimi.
// voiture = {
//   km: distanza di sola andata,
//   consommation: litri per 100 km,
//   prixCarburant: €/litro,
//   peages: pedaggi di sola andata in €,
//   allerRetour: true se si contano andata e ritorno,
//   coutManuel: (facoltativo) importo reale in € che sostituisce il calcolo
// }
export function coutVoiture(voiture, reglages = REGLAGES_DEFAUT) {
  // Se l'utente ha inserito l'importo reale (scontrino), vince lui.
  if (voiture.coutManuel != null) {
    return enCentimes(voiture.coutManuel);
  }
  const tragitti = voiture.allerRetour ? 2 : 1;
  const km = voiture.km * tragitti;
  const carburante = km * (voiture.consommation / 100) * voiture.prixCarburant;
  const pedaggi = (voiture.peages || 0) * tragitti;
  const usura = km * (reglages.indemniteKm || 0);
  return enCentimes(carburante + pedaggi + usura);
}

// Divide un importo in centesimi tra n persone in modo che la somma
// delle quote sia ESATTAMENTE il totale.
// Esempio: 1000 tra 3 -> [334, 333, 333]. I centesimi in più vanno
// ai primi della lista.
export function repartir(totalCentimes, n) {
  if (n <= 0) return [];
  const base = Math.floor(totalCentimes / n);
  const resto = totalCentimes - base * n;
  const quote = [];
  for (let i = 0; i < n; i++) {
    quote.push(i < resto ? base + 1 : base);
  }
  return quote;
}

// Saldi di una sola auto: { nome: saldo in centesimi }.
// Saldo positivo = deve ricevere soldi; negativo = deve pagare.
// voiture.conducteur: nome dell'autista; voiture.passagers: lista di nomi.
export function soldesVoiture(voiture, reglages = REGLAGES_DEFAUT) {
  const cout = coutVoiture(voiture, reglages);
  const passagers = voiture.passagers || [];

  // Chi divide la spesa? L'autista è messo per primo: se c'è un
  // centesimo in più da pagare, lo assorbe lui.
  const paganti = reglages.conducteurPaie
    ? [voiture.conducteur, ...passagers]
    : [...passagers];

  const soldes = {};
  soldes[voiture.conducteur] = 0;

  // Senza nessuno con cui dividere (autista escluso e auto vuota),
  // la spesa resta all'autista: nessun debito da registrare.
  if (paganti.length === 0) return soldes;

  // L'autista ha anticipato tutto il costo.
  soldes[voiture.conducteur] += cout;

  // Ognuno deve la sua quota.
  const quote = repartir(cout, paganti.length);
  paganti.forEach((nome, i) => {
    soldes[nome] = (soldes[nome] || 0) - quote[i];
  });
  return soldes;
}

// Somma più tabelle di saldi in una sola.
export function additionnerSoldes(listaSoldi) {
  const totale = {};
  for (const soldes of listaSoldi) {
    for (const [nome, valore] of Object.entries(soldes)) {
      totale[nome] = (totale[nome] || 0) + valore;
    }
  }
  return totale;
}

// Saldi di un'uscita (tutte le sue auto).
export function soldesSortie(sortie, reglages = REGLAGES_DEFAUT) {
  return additionnerSoldes(sortie.voitures.map((v) => soldesVoiture(v, reglages)));
}

// Saldi cumulati su più uscite.
export function soldesCumules(sorties, reglages = REGLAGES_DEFAUT) {
  return additionnerSoldes(sorties.map((s) => soldesSortie(s, reglages)));
}

// Trasforma i saldi in una lista corta di rimborsi:
// [{ de: 'Anna', a: 'Marc', montant: 1250 }] = "Anna doit 12,50 € à Marc".
// Metodo: ad ogni giro il più grande debitore paga il più grande creditore.
// Con n persone servono al massimo n-1 rimborsi.
export function remboursements(soldes) {
  // Copie di lavoro, ignorando chi è già in pari.
  const debitori = [];
  const creditori = [];
  for (const [nome, valore] of Object.entries(soldes)) {
    if (valore < 0) debitori.push({ nome, resto: -valore });
    if (valore > 0) creditori.push({ nome, resto: valore });
  }

  const lista = [];
  while (debitori.length > 0 && creditori.length > 0) {
    // Ordine dal più grande al più piccolo (a parità, ordine alfabetico,
    // così il risultato è sempre lo stesso).
    const ordina = (a, b) => b.resto - a.resto || a.nome.localeCompare(b.nome);
    debitori.sort(ordina);
    creditori.sort(ordina);

    const d = debitori[0];
    const c = creditori[0];
    const montant = Math.min(d.resto, c.resto);
    lista.push({ de: d.nome, a: c.nome, montant });

    d.resto -= montant;
    c.resto -= montant;
    if (d.resto === 0) debitori.shift();
    if (c.resto === 0) creditori.shift();
  }
  return lista;
}

// Testo leggibile di un rimborso, in francese.
export function texteRemboursement(r) {
  return `${r.de} doit ${formaterEuros(r.montant)} à ${r.a}`;
}
