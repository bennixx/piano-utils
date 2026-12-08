/**
 * Aufnahmeprotokoll: a fixed set of test recordings for developing polyphonic recognition
 * (Phase 3). Every item says exactly which keys sound, so the recordings are labelled.
 */
import { parseNote } from '../theory/notes';

export interface ProtocolItem {
  id: string;
  group: string;
  title: string;
  /** sounding notes */
  notes: number[];
  instruction: string;
  seconds: number;
  pedal?: boolean;
}

const HOLD = 'Gleichzeitig anschlagen und klingen lassen.';

function item(id: string, group: string, title: string, names: string, extra: Partial<ProtocolItem> = {}): ProtocolItem {
  const notes = names ? names.split(/\s+/).map(parseNote).sort((a, b) => a - b) : [];
  return { id, group, title, notes, instruction: HOLD, seconds: 3.5, ...extra };
}

export const PROTOCOL: readonly ProtocolItem[] = [
  item('stille', 'Raum', 'Stille (nichts spielen)', '', {
    instruction: 'Nichts spielen, nicht sprechen – nur das Raumgeräusch.',
    seconds: 3,
  }),

  // Einzeltöne über die ganze Klaviatur (auch für das Stimmgerät: Inharmonizität)
  ...['A0', 'E1', 'A1', 'C2', 'A2', 'C3', 'A3', 'C4', 'A4', 'C5', 'A5', 'C6', 'C7', 'C8'].map((n) =>
    item(`ton-${n}`, 'Einzeltöne', `Einzelton ${n}`, n, { instruction: 'Einmal kräftig anschlagen und klingen lassen.' }),
  ),

  // Intervalle
  item('int-c4-e4', 'Intervalle', 'Große Terz C4–E4', 'C4 E4'),
  item('int-c4-g4', 'Intervalle', 'Quinte C4–G4', 'C4 G4'),
  item('int-c3-c4', 'Intervalle', 'Oktave C3–C4', 'C3 C4'),
  item('int-c4-db4', 'Intervalle', 'Kleine Sekunde C4–Des4', 'C4 Db4'),

  // Dreiklänge
  item('dr-c', 'Dreiklänge', 'C-Dur, Grundstellung', 'C4 E4 G4'),
  item('dr-am', 'Dreiklänge', 'a-Moll, Grundstellung', 'A3 C4 E4'),
  item('dr-c-e', 'Dreiklänge', 'C-Dur, 1. Umkehrung (C/E)', 'E3 G3 C4'),
  item('dr-g-d', 'Dreiklänge', 'G-Dur, 2. Umkehrung (G/D)', 'D4 G4 B4'),
  item('dr-fisdim', 'Dreiklänge', 'Fis vermindert', 'F#3 A3 C4'),
  item('dr-caug', 'Dreiklänge', 'C übermäßig', 'C4 E4 G#4'),
  item('dr-c-leise', 'Dreiklänge', 'C-Dur leise (piano)', 'C4 E4 G4', { instruction: 'Gleichzeitig, aber leise anschlagen.' }),
  item('dr-c-tief', 'Dreiklänge', 'C-Dur tief', 'C2 E2 G2'),
  item('dr-c-hoch', 'Dreiklänge', 'C-Dur hoch', 'C6 E6 G6'),

  // Bass + Akkord (beide Hände)
  item('bh-c', 'Beide Hände', 'C im Bass + C-Dur rechts', 'C2 E4 G4 C5'),
  item('bh-am', 'Beide Hände', 'A im Bass + a-Moll rechts', 'A1 A3 C4 E4'),
  item('bh-voll', 'Beide Hände', 'Voller C-Dur-Akkord', 'C2 C3 G3 E4 G4 C5'),

  // Vierklänge
  item('vk-cmaj7', 'Vierklänge', 'Cmaj7', 'C4 E4 G4 B4'),
  item('vk-dm7', 'Vierklänge', 'Dm7', 'D3 F3 A3 C4'),
  item('vk-g7', 'Vierklänge', 'G7 tief', 'G2 B2 D3 F3'),
  item('vk-hm7b5', 'Vierklänge', 'Hm7♭5', 'B3 D4 F4 A4'),
  item('vk-dim7', 'Vierklänge', 'C°7', 'C4 Eb4 Gb4 A4'),
  item('vk-c6', 'Vierklänge', 'C6 (= Am7/C)', 'C4 E4 G4 A4'),

  // Jazz-Voicings mit zwei Händen
  item('jv-cmaj9', 'Erweitert', 'Cmaj9 (C3 G3 | E4 B4 D5)', 'C3 G3 E4 B4 D5'),
  item('jv-g13', 'Erweitert', 'G13 (G2 F3 | B3 E4 A4)', 'G2 F3 B3 E4 A4'),
  item('jv-dm11', 'Erweitert', 'Dm11 (D3 C4 | F4 G4 A4)', 'D3 C4 F4 G4 A4'),
  item('jv-c7s9', 'Erweitert', 'C7♯9', 'C3 E4 Bb4 D#5'),
  item('jv-esmaj7s11', 'Erweitert', 'Esmaj7♯11', 'Eb3 D4 G4 A4'),
  item('jv-cluster', 'Erweitert', 'Cluster C4–G4', 'C4 D4 E4 F4 G4'),

  // Pedal und Arpeggio
  item('ped-arp', 'Pedal', 'C-Dur-Arpeggio mit Pedal', 'C3 E3 G3 C4 E4', {
    instruction: 'Pedal treten, Töne von unten nach oben nacheinander anschlagen, alles klingen lassen.',
    seconds: 6,
    pedal: true,
  }),
  item('ped-wechsel', 'Pedal', 'Akkordwechsel C → G7 mit Pedal', 'C3 E4 G4 C5 G2 F4 B4 D5', {
    instruction: 'C-Dur (C3 E4 G4 C5) anschlagen, dann Pedal wechseln und G7 (G2 F4 H4 D5) spielen. Beide Akkorde sind beschriftet.',
    seconds: 6,
    pedal: true,
  }),
];
