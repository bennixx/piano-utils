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

**Sessions** (Wunsch nach dem ersten Test am Klavier): Der Trainer zeigt nicht sofort Aufgaben,
sondern zuerst die Einstellungen einer Session – Stufe, Ablauf (Anzahl 10–50 · Zeit 1–10 min ·
Serie bis zum ersten Fehler · frei), Aufgaben, Darstellung und Bewertung – dazu Verlauf und
Statistik, und einen Knopf „Session starten“. Danach folgt eine Auswertung (richtig/falsch,
Ø Antwortzeit, beste Serie, Fehlerliste) mit „Fehler wiederholen“. Die Reaktionszeit wird bei jeder
Aufgabe gemessen und in Verlauf und Statistik gezeigt. Spaced Repetition: pro Aufgabe ein
gleitender Sicherheitswert; schwache und langsame Aufgaben werden öfter gezogen, die vorige nie
direkt wieder. Statistik: Einzelnoten als Heatmap auf der Klaviatur, sonst pro Intervall/Akkordtyp,
dazu die schwächsten Aufgaben. Tonart (Stufen 1–4): nur leitereigene Töne bzw. Akkorde, mit
Vorzeichen im Notensystem und Stufenangabe (z. B. „V7 in G-Dur“). Verlauf und Statistik liegen im
localStorage (Sessions auf 200 begrenzt).

**Mikrofon im Trainer:** Hier muss nicht frei erkannt, sondern nur *geprüft* werden, ob die
erwarteten Töne klingen (und keine falschen). Das ist deutlich robuster als freie Erkennung.
Umgesetzt (Dez. 2026): Es zählt nur Klang nach einem neuen Anschlag (der nachklingende Akkord der
vorigen Aufgabe wird ignoriert); gelöst, wenn 3 von 4 Analysefenstern passen, und nur in den ersten
~0,5 s nach dem Anschlag, weil der abklingende Ton mehrdeutig wird. Den tiefsten Ton bestimmt die
jeweils stärkste Oktave jeder Tonklasse (die Erkennung schiebt Bass-Energie oft eine Oktave höher).
Gemessen an den eigenen Aufnahmen (Akkorde bis vier Töne, `tools/eval-trainer.ts`): richtig
gespielt wird bei Tonnamen in 98 %, mit Umkehrung in 94 %, bei exakten Tasten in 91 % erkannt,
etwa 0,25 s nach dem Anschlag; abgewandelte Aufgaben (ein Ton daneben, ein Ton mehr/weniger,
andere Umkehrung) werden zu 94–96 % abgelehnt.
Nimmt man die Aufnahmen mit fünf und mehr Tönen hinzu, sinkt die Erkennung auf 95 / 92 / 90 % –
für Stufe 5–6 helfen „Tonnamen“ und „Optionale Töne dürfen fehlen“; MIDI und Antippen haben diese
Grenze nicht.

### 1.3 Akkord-Erkenner
- Gespielte Töne → Notennamen, Klaviatur, Notensystem, **Akkordsymbol + Alternativen** (C6 = Am7/C),
  Umkehrung, Intervalle zum Grundton, **Funktion in gewählter Tonart** (Stufe, T/S/D).
- Enharmonisch korrekte Schreibweise abhängig von Tonart.
- **Sammelmodus:** Töne nacheinander anspielen und sammeln (wichtig fürs Mikrofon, Arpeggien).
- **Mitschrift:** aktuellen Akkord per Tipp übernehmen → Akkordfolge → Skizzenbuch.
- Passende Skalen zum Akkord.

Umgesetzt (Dez. 2026): Seite „Akkorde“ mit Eingabe über Mikrofon, MIDI und Antippen, Modi „Live“ und
„Sammeln“, Akkordsymbol mit bis zu fünf anderen Lesarten zum Antippen, Lage (Umkehrung, fremder
Basston), Rolle jedes Tons (1, ♭3, 5 …), Notensystem mit Vorzeichen, Tonart in Dur und Moll mit
Stufe, Funktionssymbol (T, Sp, D, DD, Zwischendominanten, ♭VII leiterfremd …) und Skalen, die
Tonart-eigene zuerst. Mitschrift: Akkorde übernehmen, wieder anzeigen, als Text kopieren
(Symbole und Stufen). Mikrofon (`core/recognizer`, `tools/eval-chords.ts`): Nach jedem Anschlag
werden die Analysefenster 4–12 gemittelt (die ersten enthalten noch den Anschlag, später wird der
Ton mehrdeutig); eine Tonklasse klingt ab 27 % der stärksten Taste, ganz unten (unter E1) erst ab
50 %. Gemessen an den eigenen Aufnahmen bis vier Töne: Tonklassen 97 %, Bass 94 %, Akkordname 95 %
(Grundton und Typ 100 %), Wechsel zum nächsten Akkord mit gedämpftem Vorgänger 100 %; mit fünf und
mehr Tönen 95 % / 91 %. Anzeige nach ~0,25 s, fest nach ~0,5 s. Grenze: Klingt der vorige Akkord
mit Pedal weiter, stimmen nur ~2/3 der Wechsel (Abziehen des Vorher-Klangs oder „nur neu
angeschlagene Töne“ brachten mit Pedal etwas, kosteten aber ohne Pedal mehr) – die App rät, das
Pedal zwischen den Akkorden zu heben.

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
| UI | Svelte 5 (Runes); helles und dunkles Farbschema nach Systemeinstellung (CSS-Variablen); Klaviatur mit Mindest-Tastenbreite, auf schmalen Displays seitlich scrollbar mit Übersichtsleiste |
| PWA | vite-plugin-pwa (Workbox), offline, installierbar |
| Musiktheorie | eigener Kern (`src/core/theory`): Schreibweisen, deutsche/internationale Namen, Akkordbenennung |
| Notensatz | VexFlow |
| Klangausgabe | Web Audio (+ Klavier-Samples, später) |
| Tonhöhe einstimmig | McLeod Pitch Method (NSDF via FFT) im Analyse-Worker; das Stimmgerät misst genauer über die Teiltöne: Taste per Tasten-Vorlagen erkennen, dann f0 und Inharmonizität B aus bis zu 40 Teiltönen fitten, angezeigt wird Teilton 1 |
| Tonhöhe mehrstimmig | Tasten-Vorlagen (Teiltöne mit Spreizung und Inharmonizität, Lautstärkeprofil gemessen am eigenen Klavier) + nichtnegative kleinste Quadrate (NNLS) im Analyse-Worker; Prüf-Modus für den Trainer; Basic Pitch (TF.js) als mögliche spätere Alternative |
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
    theory/    Noten, Schreibweise, Akkorde, Stufen/Funktionen, Skalen (+ Tests)
    dsp/       FFT, Tonhöhenerkennung (+ Tests)
    audio/     AudioEngine, Worklet, Analyse-Worker
    input/     Noten-Hub, Touch, MIDI, Mikrofon
    tuning/    Stimmgerät: Teiltonmessung, Check, Verlauf
    trainer/   Notentrainer: Aufgaben, Bewertung, Mikrofon-Prüfung
    recognizer/ Akkord-Erkenner: freie Erkennung nach dem Anschlag
  lib/         Einstellungen, Hilfsfunktionen
  ui/          Klaviatur, Notensystem, Layout
  features/    tuner/ trainer/ chords/ metronome/ …
```

---

## 3. Phasen

| Phase | Inhalt | Status |
|---|---|---|
| 1 Fundament | Setup, PWA, Theorie-Kern + Tests, FFT + MPM, Audio-Pipeline, Eingabeschicht (Touch, MIDI, Mikro einstimmig), Klaviatur, Notensystem, App-Gerüst, Labor-Seite | erledigt |
| 2 Stimmgerät | Live-Modus, Stimmungs-Check mit Karte, Verlauf + Vergleich, Spreizkurve, Referenzton · Messung über Teiltöne (an eigenen Aufnahmen: im Mittel 0,65 ct von der Referenz statt 4,3 ct, A0 messbar) | erledigt |
| 3 Mehrstimmige Erkennung | ✓ Aufnahmewerkzeug (Labor → Testaufnahmen, Export als ZIP) · ✓ Auswertung der Aufnahmen vom eigenen Klavier (`tools/`) · ✓ Pegel-Schwellen und Pegelbewertung an rohes Handy-Mikrofon angepasst · ✓ Erkennung mehrerer Töne (Vorlagen + NNLS): Tonklassen bei 36 von 43 Aufnahmen exakt · ✓ Prüf-Modus: Tonklassen 93 % richtig angenommen / 98 % falsch abgelehnt, exakte Tasten 80 % / 95 % · ✓ Labor: Live-Test „Mehrere Töne“ · offen: Basic Pitch als Vergleich | weitgehend erledigt |
| 4 Notentrainer | ✓ Schritt 1: Stufen 1–4 (Einzelnoten, Intervalle, Drei- und Vierklänge mit Umkehrungen), Aufgabe als Noten/Tasten/Namen/Symbol, Bewertung nach Tonnamen/Umkehrung/exakt (+ „Quinte darf fehlen“), Rückmeldung zu fehlenden/falschen Tönen, Prüfung über Mikrofon, MIDI und Bildschirm-Klaviatur · ✓ Schritt 2: Sessions mit Einstellungen vorab, Abläufe Anzahl/Zeit/Serie/frei, Auswertung mit „Fehler wiederholen“, Verlauf, Reaktionszeit, Lösung nach Zeit, Stufen 5–6 (erweiterte, alterierte und Slash-Akkorde), Tonart mit Vorzeichen und Stufen, Spaced Repetition, Statistik mit Heatmap · offen: Presets, Tonumfang/Hilfslinien einstellbar, Moll-Tonarten | weitgehend erledigt |
| 5 Akkord-Erkenner | ✓ Live-Erkennung über Mikrofon, MIDI und Antippen, Sammelmodus, Alternativen, Funktionsanalyse in Dur und Moll, passende Skalen, Mitschrift (kopierbar) · offen: Mitschrift ins Skizzenbuch (mit Phase 6), Erkennung mit Pedal | weitgehend erledigt |
| 6 Üben & Komponieren | Metronom, Lexikon, Skizzenbuch, Quintenzirkel, Export | offen |
| 7 Optional | Gehörbildung, Blattspiel, Übetagebuch, Audio-Memos | offen |

Phase 2 kommt vor dem Trainer, weil sie nur einstimmige Erkennung braucht und am schnellsten echten
Nutzen bringt. Phase 3 ist das größte technische Risiko und wird früh mit echten Aufnahmen geklärt.

## 4. Risiken
| Risiko | Gegenmaßnahme |
|---|---|
| Mehrstimmige Mikrofon-Erkennung ungenau | Prüfen statt frei erkennen (Trainer), Sammelmodus, Konfidenz anzeigen, frühe Messung mit echten Aufnahmen |
| Schwacher Grundton im Bass | Periodizitäts-Messung (MPM) braucht keinen starken Grundton; Oktavfehler werden im Check toleriert |
| Inharmonizität verschiebt die Messung | Gemessen (Dez. 2026, eigenes Klavier): MPM liest in der Mitte 3–4 ct, im Bass 13–16 ct (E1, C2) über dem Grundton, A0 gar nicht. Die Teiltonanalyse (Fit von f0 und B über bis zu 40 Teiltöne) trifft dagegen die typische Spreizkurve auf ±3 ct. **Gelöst:** Live-Stimmgerät und Check messen über die Teiltöne; der Check speichert B je Taste (Grundlage für eine später aus dem eigenen Klavier berechnete Spreizkurve) |
| Gespreizte Stimmung wirkt „verstimmt“ | wählbare Referenzkurve |
| Raumgeräusche | Pegel-Schwelle, Mindest-Stabilität, Pegelanzeige |
| Leises Mikrofonsignal | Android liefert ohne automatische Verstärkung nur etwa −30…−40 dBFS bei kräftigem Spiel, aber mit ~50 dB Abstand zum Rauschen. Schwellen liegen deshalb bei −70 dBFS (Ton messbar) und −60 dBFS (neuer Ton); die Klarheit trennt Ton von Rauschen |
| Android-Audio-Latenz | für Anzeige/Trainer unkritisch (< 100 ms) |
