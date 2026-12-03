# Covoit CAF Avignon

Calcolatore delle spese di car sharing per le uscite del Club Alpin Français di Avignon.
App online: https://lucaktm.github.io/covoit-caf-avignon/

La specifica completa è in [SPEC.md](SPEC.md).

## Requisiti

- [Node.js](https://nodejs.org) versione 24 o più recente (serve solo per i test
  e il server locale, l'app pubblicata è statica).

## Provare l'app

```
npm start
```

Poi aprire http://localhost:8000 nel browser. Per fermare il server: `Ctrl+C`.

## Aggiornare i dati dei pedaggi

```
npm run peages
```

Rigenera `data/peages.json` dai dati aperti OpenTollData (licenza ODbL).

## Lanciare i test

```
npm test
```

## App installabile (PWA)

Sul telefono, aprire l'app nel browser e scegliere "Ajouter à l'écran d'accueil"
(Chrome: menu ⋮, Safari: bottone Condividi). L'app si apre anche senza rete,
in modalità manuale.

- Le icone si rigenerano con `npm run icones` (disegno in `scripts/icones.js`).
- Se si aggiunge un file all'app, aggiungerlo alla lista `FILES` in `sw.js` e
  cambiare `VERSION`. Il test `tests/pwa.test.js` segnala i file dimenticati.
