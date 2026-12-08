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
