# Piano Utils

Werkzeugkasten fürs Klavierspielen und Komponieren als installierbare Web-App (PWA):
Stimmgerät, Notentrainer und Akkord-Erkenner. Alle Audiodaten bleiben auf dem Gerät.

**App:** https://bennixx.github.io/piano-utils/

Plan und Stand: [PLAN.md](PLAN.md)

## Entwicklung

```sh
npm install
npm run dev     # Entwicklungsserver
npm test        # Unit-Tests
npm run check   # Typprüfung
npm run build   # Produktions-Build nach dist/
```

Jeder Push auf `main` wird automatisch gebaut und auf GitHub Pages veröffentlicht.

## Auswertung von Testaufnahmen

Aufnahmen aus *Labor → Testaufnahmen* (ZIP) in `testdata/` legen – der Ordner ist von Git
ausgenommen. Die Werkzeuge nehmen automatisch die neueste ZIP-Datei:

```sh
npm run tool tools/eval-tuner.ts      # Stimmgerät: Teiltonmessung und Check gegen Referenz
npm run tool tools/eval-mono.ts       # Einzeltöne: Pegel und einfache Tonhöhenerkennung (MPM)
npm run tool tools/eval-partials.ts   # Teiltöne, Inharmonizität, Vergleich mit MPM
npm run tool tools/eval-poly.ts -- --verbose   # mehrstimmige Erkennung je Aufnahme
npm run tool tools/eval-verify.ts     # Prüf-Modus: einzelne Analysefenster
npm run tool tools/eval-trainer.ts    # Mikrofon-Prüfung des Trainers wie in der App (--verbose, --sweep rule|bass|rise)
npm run tool tools/eval-chords.ts     # freie Akkord-Erkennung wie in der App (--verbose, --all, --pedal, --sweep class|window|low|bass)
npm run tool tools/sweep-poly.ts      # Parameter-Suche
npm run tool tools/extract-profile.ts # Teiltonprofil neu erzeugen (src/core/dsp/piano-profile.ts)
```
