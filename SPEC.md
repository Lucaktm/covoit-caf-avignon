# Covoit CAF Avignon

## Visione finale (NON da realizzare ora, serve a fare scelte compatibili)
App per il Club Alpin Français di Avignon: calendario delle uscite, iscrizione,
sezione car sharing per ogni uscita (offro posti / cerco posto), chat per
appuntamenti e spese, divisione automatica dei costi stile Tricount.
Installabile come PWA, ospitata gratis (GitHub Pages), backend Supabase free.

## Vincoli permanenti
- Costo zero: solo servizi gratuiti e dati aperti, nessuna API a pagamento.
- Interfaccia in francese, mobile first, accessibile (WCAG AA, label su ogni
  campo, navigazione da tastiera, caratteri grandi, contrasto alto).
- Frontend statico, il più semplice possibile, compatibile con GitHub Pages.
- Logica di calcolo separata dall'interfaccia e coperta da test.
- Codice commentato in modo semplice: sto imparando.

## Roadmap
- Fase 1: calcolatore automatico locale (dati in localStorage, nessun account).
- Fase 2: uscite condivise con Supabase, PWA, invito via link/QR, stato "payé".
- Fase 3: calendario uscite, iscrizioni, offerta/ricerca posti, chat.

## FASE 1: specifica

### Passo 0 obbligatorio: verifica delle fonti dati
Prima dell'app, scrivi piccole pagine di prova per verificare che ogni servizio
risponda davvero dal browser (anche CORS), e annota i risultati in SPEC.md:
1. Autocompletamento/geocodifica indirizzi: Géoplateforme IGN (data.geopf.fr).
2. Calcolo itinerario in auto: Géoplateforme IGN, servizio "itineraire"
   (senza chiave, max 5 richieste/s). Serve distanza e tracciato.
3. Prezzi carburanti: dataset "prix-des-carburants-en-france-flux-instantane-v2"
   su data.economie.gouv.fr (Gazole, SP95, E10, SP98, E85, GPLc).
4. Pedaggi: valuta i dati aperti OpenTollData (github louis2038/OpenTollData)
   e il dataset tolls-fr-2026.json di github OzakIOne/peagemap. Verifica la
   licenza prima di usarli e dimmi quale scegli e perché.
Se un servizio non funziona, fermati e proponimi alternative gratuite.

### Funzionalità
1. Partecipanti: lista di nomi riutilizzabile.
2. Uscita: data, nome, luogo di arrivo.
3. Auto (una o più per uscita): autista, passeggeri, punto di partenza,
   categoria di veicolo con consumo predefinito modificabile (L/100 km),
   tipo di carburante, andata e ritorno sì/no.
4. Calcolo automatico per ogni auto:
   costo = km × consumo/100 × prezzo carburante + pedaggi stimati.
   Prezzo carburante = media delle stazioni entro un raggio configurabile
   dal punto di partenza, con data di aggiornamento visibile.
   Ogni valore automatico (km, prezzo, pedaggi) è modificabile a mano,
   per esempio con l'importo reale dello scontrino.
5. Impostazioni del club: l'autista paga la sua quota sì/no (default sì),
   eventuale indennità di usura in €/km (default 0), raggio di ricerca stazioni.
6. Risultati: quota di ciascuno, saldi cumulati su più uscite, lista minima
   di rimborsi "X doit Y € à Z", arrotondamenti al centesimo corretti.
7. Bottone "Copier le résumé" per WhatsApp; export/import JSON.
8. Se la rete non c'è, l'app resta utilizzabile in modalità manuale.

### Test
Test automatici della logica di calcolo: una auto con 4 persone, autista
incluso ed escluso, più auto, più uscite con saldi che si compensano,
arrotondamenti. Spiegami come lanciarli.

### Come provo l'app
Avvia un piccolo server locale e dimmi quale indirizzo aprire nel browser.

## Risultati delle verifiche (2026-12-02)

Pagina di prova: `verifiche/index.html` (aprire http://localhost:8000/verifiche/).
Tutti i servizi rispondono con `Access-Control-Allow-Origin: *`, quindi sono
utilizzabili direttamente dal browser.

| Servizio | URL | Esito |
|---|---|---|
| Indirizzi IGN | `https://data.geopf.fr/geocodage/completion/?text=...` | OK. Restituisce indirizzo completo e coordinate (x = lon, y = lat). |
| Itinerario IGN | `https://data.geopf.fr/navigation/itineraire?resource=bdtopo-osrm&profile=car...` | OK. Avignon → Briançon: 297,2 km, 271 min, tracciato GeoJSON. Senza chiave. |
| Carburanti | `https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records` con `within_distance(geom, ..., 10km)` | OK. 34 stazioni entro 10 km da Avignon. Campi `<carburante>_prix` e `<carburante>_maj` (data di aggiornamento) per gazole, sp95, e10, sp98, e85, gplc. Prezzo null se la stazione non lo vende. |
| Pedaggi | file su raw.githubusercontent.com | Accesso tecnico OK, ma vedi licenze qui sotto. |

### Pedaggi: licenze e copertura

- **OpenTollData** (louis2038): dati sotto licenza **ODbL 1.0** (codice AGPL-3.0).
  Utilizzabile citando la fonte. Copertura insufficiente per il club: AREA completo,
  ASF "in progress" (A7, A9), COFIROUTE parziale, **ESCOTA assente** (A8, A51).
- **peagemap** (OzakIOne): `tolls-fr-2026.json`, 579 caselli e 16 624 tariffe di
  17 concessionari, aggiornato il 2026-11-26. Copertura ottima, ma **il repository
  non ha nessuna licenza**: per legge tutti i diritti restano all'autore, quindi
  non possiamo riutilizzarlo senza il suo permesso. I dati sono generati da fonti
  ufficiali pubbliche (file tariffari di Vinci Autoroutes, APRR su data.gouv.fr).

**Decisione (2026-12-02): stima automatica + verifica manuale.**
- Fonte automatica: OpenTollData (ODbL, citare la fonte nell'app). Se l'autore di
  peagemap aggiunge una licenza aperta, si passa a peagemap (copertura migliore).
- Il pedaggio stimato è sempre segnato "estimation à vérifier", con link al
  simulatore ufficiale, e resta modificabile a mano (es. importo dello scontrino).
- Se il percorso passa da tratte non coperte dai dati, l'app lo dice chiaramente
  ("péage non estimé, à saisir") invece di mostrare un importo sbagliato.

## Calcolo automatico (passo 5, 2026-12-02)

- **Itinerario**: risorsa IGN `bdtopo-pgr` (non `bdtopo-osrm`), perché è l'unica che
  restituisce per ogni tratto `acces_vehicule_leger` ("A péage") e `cpx_gestionnaire`
  (ASF, AREA, ESCOTA...). Così l'app sa quali gestori incontra il percorso.
- **Pedaggi**: `npm run peages` scarica i CSV di OpenTollData (ASF, APRR, AREA,
  COFIROUTE) e produce `data/peages.json` (base derivata, resta sotto ODbL; fonte citata
  nel piè di pagina). ASF ora copre A7, A9, A54: la nota "in progress" del passo 2 è
  superata per la zona di Avignon.
- **Metodo**: per ogni tratto a pedaggio continuo, ingresso = casello più vicino
  all'inizio (< 1 km), uscita = più vicino alla fine, più le barriere attraversate
  (< 80 m). Prezzi classe 1 tra caselli consecutivi.
- **Prove reali da Avignon**: Lyon 23,10 €, Grenoble 23,50 €, Toulouse 34,70 €,
  Montpellier 6,80 €, Marseille 7,80 €, Nîmes 1,60 €, Orange 1,20 €, Ventoux 0 €.
  Briançon (ESCOTA, A51) e Chamonix (ATMB) -> "péage non estimé, à saisir".
- **Carburante**: media delle stazioni nel raggio, ignorando i prezzi più vecchi di
  15 giorni; date di aggiornamento mostrate sotto il campo.
