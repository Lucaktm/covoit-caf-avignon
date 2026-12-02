// Pagina di prova del Passo 0: controlla che ogni servizio risponda dal browser.
// Se un servizio non autorizza il CORS, fetch() fallisce con "Failed to fetch".

// Punto di prova: la stazione di Avignon Centre (longitudine, latitudine).
const AVIGNON = { lon: 4.8055, lat: 43.9419 };
const BRIANCON = { lon: 6.6433, lat: 44.8986 };

// Scarica un indirizzo e restituisce il JSON. Si arrende dopo 15 secondi.
async function scarica(url) {
  const risposta = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!risposta.ok) throw new Error(`HTTP ${risposta.status}`);
  return risposta.json();
}

// Le 4 prove. Ognuna restituisce un testo da mostrare nella pagina.
const PROVE = {
  async adresses() {
    const url = 'https://data.geopf.fr/geocodage/completion/?text='
      + encodeURIComponent('Avignon gare') + '&maximumResponses=5';
    const dati = await scarica(url);
    return dati.results.map((r) => `${r.fulltext}  (${r.x}, ${r.y})`).join('\n');
  },

  async itineraire() {
    const url = 'https://data.geopf.fr/navigation/itineraire'
      + '?resource=bdtopo-osrm&profile=car&optimization=fastest'
      + `&start=${AVIGNON.lon},${AVIGNON.lat}&end=${BRIANCON.lon},${BRIANCON.lat}`
      + '&geometryFormat=geojson&distanceUnit=kilometer&timeUnit=minute';
    const dati = await scarica(url);
    return `Avignon → Briançon : ${dati.distance.toFixed(1)} km, `
      + `${Math.round(dati.duration)} min, `
      + `tracé de ${dati.geometry.coordinates.length} points`;
  },

  async carburants() {
    // Filtro geografico: stazioni entro 10 km dal punto di partenza.
    const parametri = new URLSearchParams({
      where: `within_distance(geom, geom'POINT(${AVIGNON.lon} ${AVIGNON.lat})', 10km)`,
      select: 'ville,gazole_prix,gazole_maj,sp95_prix,e10_prix,sp98_prix,e85_prix,gplc_prix',
      limit: '100',
    });
    const url = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/'
      + 'prix-des-carburants-en-france-flux-instantane-v2/records?' + parametri;
    const dati = await scarica(url);
    // Per ogni carburante: media dei prezzi delle stazioni che lo vendono.
    const righe = ['gazole', 'sp95', 'e10', 'sp98', 'e85', 'gplc'].map((c) => {
      const prezzi = dati.results.map((s) => s[`${c}_prix`]).filter((p) => p != null);
      const media = prezzi.length ? (prezzi.reduce((a, b) => a + b, 0) / prezzi.length).toFixed(3) : '-';
      return `${c.toUpperCase()} : ${media} €/L (${prezzi.length} stations)`;
    });
    return `${dati.total_count} stations à moins de 10 km\n` + righe.join('\n');
  },

  async peages() {
    const otd = await scarica('https://raw.githubusercontent.com/louis2038/OpenTollData/main/TollPrice_DataBase/toll_price_AREA.json');
    const pm = await scarica('https://raw.githubusercontent.com/OzakIOne/peagemap/main/public/data/tolls-fr-2026.json');
    // Mostriamo solo la "forma" dei dati: chiavi principali e numero di elementi.
    const forma = (o) => Object.entries(o)
      .map(([k, v]) => `  ${k} : ${Array.isArray(v) ? v.length + ' éléments' : typeof v}`).join('\n');
    return `OpenTollData (AREA) :\n${forma(otd)}\n\npeagemap :\n${forma(pm)}`;
  },
};

// Collega ogni bottone alla sua prova.
for (const bottone of document.querySelectorAll('button[data-test]')) {
  bottone.addEventListener('click', async () => {
    const uscita = bottone.nextElementSibling; // il <pre> subito dopo il bottone
    uscita.textContent = 'Test en cours…';
    try {
      const testo = await PROVE[bottone.dataset.test]();
      uscita.innerHTML = '<span class="ok">OK</span>\n';
      uscita.append(testo);
    } catch (errore) {
      uscita.innerHTML = '<span class="ko">ÉCHEC</span>\n';
      uscita.append(String(errore));
    }
  });
}
