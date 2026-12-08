# Piano-Utils – Plan

Werkzeugkasten fürs Klavierspielen und Komponieren als installierbare Web-App (PWA).

**Zielumgebung:** akustisches Klavier, Android-Tablet/-Handy mit Chrome.
Daraus folgt: **Das Mikrofon ist die Haupteingabe.** Die Bildschirm-Klaviatur ist immer verfügbar,
MIDI wird mitgedacht (kostet wenig, nützlich für Tests am PC oder ein späteres Digitalpiano), hat aber
keine Priorität.

---

## 1. Features

### 1.1 Stimmgerät & Stimmungs-Check
- **Live-Modus:** erkannte Note (deutsch: Cis/Des, H/B – oder international), Abweichung in Cent
  (Nadel + Verlauf), Frequenz, Stabilitätsanzeige. Bereich A0–C8.
- **Referenz-A** einstellbar (415–466 Hz; Standard 440, alternativ 442/443).
- **Stimmungs-Check:** Taste für Taste anspielen (alle 88, jede Oktave, nur weiße Tasten …). Ergebnis:
  - **Stimmungskarte** über die Klaviatur (grün < ±5 ct, gelb, rot > ±15 ct)
  - Kennzahlen: mittlere Abweichung („ganzes Klavier ~18 ct zu tief“), Streuung, größte Ausreißer
  - Speichern mit Datum, Vergleich zwischen Messungen (vor/nach dem Stimmen, über Monate)
- **Spreizung:** Klaviere werden absichtlich gespreizt gestimmt. Bezug wählbar: gleichstufig oder
  typische Spreizkurve; später aus gemessener Inharmonizität berechnet.
- Referenzton abspielen.
- *Später:* Unisono-Schwebungen erkennen (3 Saiten eines Tons nicht gleich).

### 1.2 Notentrainer
Drei frei kombinierbare Achsen:

**Aufgabe (was gezeigt wird):** markierte Tasten · Noten (Violin-, Bass-, Klaviersystem, mit/ohne
Tonart-Vorzeichen) · Notennamen (deutsch/international) · Akkordsymbole · optional Stufen (ii–V–I in X).

**Inhalt (Stufen, einzeln an-/abwählbar, plus Presets):**
1. Einzelnoten (Tonumfang, Vorzeichen, Hilfslinien einstellbar)
2. Intervalle
3. Dreiklänge: Dur, Moll, vermindert, übermäßig, sus2/sus4; Grundstellung/Umkehrungen
4. Vierklänge: maj7, 7, m7, m7♭5, °7, m(maj7), 6, m6
5. Erweiterte Akkorde: add9, 6/9, 9, 11, 13
6. Alteriert/komplex: 7♭9, 7♯9, 7♯11, 7♭13, alt, Slash-Akkorde

**Bewertung:** nur Tonklassen (Lage egal) · Umkehrung muss stimmen · exakte Tasten.
Option: Quinte darf bei Vier- und Mehrklängen fehlen.

**Modi:** freies Üben, Zeit-Challenge, Serie, Reaktionszeit. Feedback zeigt fehlende/falsche Töne;
Lösung nach einstellbarer Zeit. **Spaced Repetition:** Schwaches kommt häufiger. Statistik pro
Note/Akkord (Heatmap auf der Klaviatur). Optional Tonart-Bezug.

**Mikrofon im Trainer:** Hier muss nicht frei erkannt, sondern nur *geprüft* werden, ob die
erwarteten Töne klingen (und keine falschen). Das ist deutlich robuster als freie Erkennung.

### 1.3 Akkord-Erkenner
- Gespielte Töne → Notennamen, Klaviatur, Notensystem, **Akkordsymbol + Alternativen** (C6 = Am7/C),
  Umkehrung, Intervalle zum Grundton, **Funktion in gewählter Tonart** (Stufe, T/S/D).
- Enharmonisch korrekte Schreibweise abhängig von Tonart.
- **Sammelmodus:** Töne nacheinander anspielen und sammeln (wichtig fürs Mikrofon, Arpeggien).
- **Mitschrift:** aktuellen Akkord per Tipp übernehmen → Akkordfolge → Skizzenbuch.
- Passende Skalen zum Akkord.

### 1.4 Weitere Features
| Feature | Priorität |
|---|---|
| Metronom (Taktarten, Betonungen, Unterteilungen, Tap-Tempo, Tempo-Trainer) | hoch |
| Akkord-/Skalen-Lexikon (Akkord wählen → Klaviatur, Noten, Klang, Umkehrungen, Voicings) | hoch |
| Kompositions-Skizzenbuch (Folgen sammeln, abspielen, transponieren, Export MIDI/MusicXML/Text) | hoch |
| Ideen festhalten (Audio-Memo mit einem Tipp) | mittel |
| Quintenzirkel + diatonische Akkorde + „Was passt als Nächstes?“ | mittel |
| Gehörbildung (Intervalle, Akkordqualitäten, Folgen) | mittel |
| Skalen-/Kadenz-Trainer durch alle Tonarten | mittel |
| Übetagebuch / Statistik | mittel |
| Blattspiel-Trainer (kurze Phrasen) | später |

---

## 2. Technik

| Bereich | Wahl |
|---|---|
| Sprache / Build | TypeScript, Vite |
| UI | Svelte 5 (Runes) |
| PWA | vite-plugin-pwa (Workbox), offline, installierbar |
| Musiktheorie | eigener Kern (`src/core/theory`): Schreibweisen, deutsche/internationale Namen, Akkordbenennung |
| Notensatz | VexFlow |
| Klangausgabe | Web Audio (+ Klavier-Samples, später) |
| Tonhöhe einstimmig | McLeod Pitch Method (NSDF via FFT) im Analyse-Worker |
| Tonhöhe mehrstimmig | Spektrum/Harmonie-Salienz (Prüfen im Trainer), Evaluierung Basic Pitch (TF.js) für freie Erkennung |
| Speicher | localStorage (Einstellungen, Stimmungs-Checks – nur wenige kB), IndexedDB/Dexie sobald Datenmengen wachsen (Trainer-Statistik, Skizzen) |
| Tests | Vitest (Theorie-Kern, DSP), später Playwright |
| Hosting | statisch über HTTPS (GitHub Pages / Cloudflare Pages); keine Daten verlassen das Gerät |

### Audio-Pipeline
```
Mikrofon ─► AudioWorklet (capture) ──MessageChannel──► Analyse-Worker ──► Hauptthread (UI)
            nur Puffern, keine Last                    FFT, MPM, später Polyphonie
```
- `getUserMedia` mit `echoCancellation/noiseSuppression/autoGainControl = false` (sonst verfälscht
  Android das Klaviersignal).
- Analyse außerhalb des Audio- und des UI-Threads → keine Aussetzer, keine UI-Ruckler.
- AudioContext startet erst nach Nutzer-Tipp; Wake Lock hält das Display an.

### Eingabeschicht
Alle Quellen (Mikrofon, Touch, MIDI) liefern `NoteEvent`s (`on`/`off`, MIDI-Nummer, Quelle) in einen
gemeinsamen Hub. Zusätzlich gibt es für das Stimmgerät den kontinuierlichen Tonhöhen-Strom.

### Ordnerstruktur
```
src/
  core/
    theory/    Noten, Schreibweise, Akkorde (+ Tests)
    dsp/       FFT, Tonhöhenerkennung (+ Tests)
    audio/     AudioEngine, Worklet, Analyse-Worker
    input/     Noten-Hub, Touch, MIDI, Mikrofon
  lib/         Einstellungen, Hilfsfunktionen
  ui/          Klaviatur, Notensystem, Layout
  features/    tuner/ trainer/ chords/ metronome/ …
```

---

## 3. Phasen

| Phase | Inhalt | Status |
|---|---|---|
| 1 Fundament | Setup, PWA, Theorie-Kern + Tests, FFT + MPM, Audio-Pipeline, Eingabeschicht (Touch, MIDI, Mikro einstimmig), Klaviatur, Notensystem, App-Gerüst, Labor-Seite | erledigt |
| 2 Stimmgerät | Live-Modus, Stimmungs-Check mit Karte, Verlauf + Vergleich, Spreizkurve, Referenzton | erledigt |
| 3 Mehrstimmige Erkennung | ✓ Aufnahmewerkzeug (Labor → Testaufnahmen: 45 beschriftete Aufgaben + eigene, Export als ZIP mit WAV + manifest.json) · offen: Aufnahmen vom eigenen Klavier auswerten, Salienz-Analyse, Prüf-Modus, Evaluierung Basic Pitch | in Arbeit |
| 4 Notentrainer | Stufen 1–6, alle Aufgaben-Darstellungen, Bewertung, Modi, Spaced Repetition, Statistik | offen |
| 5 Akkord-Erkenner | Live-Erkennung, Sammelmodus, Funktionsanalyse, Mitschrift | offen |
| 6 Üben & Komponieren | Metronom, Lexikon, Skizzenbuch, Quintenzirkel, Export | offen |
| 7 Optional | Gehörbildung, Blattspiel, Übetagebuch, Audio-Memos | offen |

Phase 2 kommt vor dem Trainer, weil sie nur einstimmige Erkennung braucht und am schnellsten echten
Nutzen bringt. Phase 3 ist das größte technische Risiko und wird früh mit echten Aufnahmen geklärt.

## 4. Risiken
| Risiko | Gegenmaßnahme |
|---|---|
| Mehrstimmige Mikrofon-Erkennung ungenau | Prüfen statt frei erkennen (Trainer), Sammelmodus, Konfidenz anzeigen, frühe Messung mit echten Aufnahmen |
| Schwacher Grundton im Bass | Periodizitäts-Messung (MPM) braucht keinen starken Grundton; Oktavfehler werden im Check toleriert |
| Inharmonizität verschiebt die Messung | MPM misst die Periodizität des ganzen Klangs; bei realen Saiten liegt sie je nach Taste einige Cent über dem Grundton. Für die Kennzahl „Unreinheit in sich“ (Streuung) fast egal, für absolute Werte relevant. Später: Messung einzelner Teiltöne + gemessene Inharmonizität statt typischer Spreizkurve |
| Gespreizte Stimmung wirkt „verstimmt“ | wählbare Referenzkurve |
| Raumgeräusche | Pegel-Schwelle, Mindest-Stabilität, Pegelanzeige |
| Android-Audio-Latenz | für Anzeige/Trainer unkritisch (< 100 ms) |
