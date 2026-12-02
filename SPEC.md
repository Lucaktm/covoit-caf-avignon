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
