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
