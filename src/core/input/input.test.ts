import { describe, expect, it } from 'vitest';
import { NoteHub } from './hub';
import { MonoNoteTracker } from './mic-mono';
import type { PitchMessage } from '../audio/messages';

const pitch = (freq: number, clarity = 0.97, rms = 0.05): PitchMessage => ({ type: 'pitch', freq, clarity, rms, time: 0 });

describe('NoteHub', () => {
  it('führt Quellen zusammen', () => {
    const hub = new NoteHub();
    const events: string[] = [];
    hub.subscribe((e) => events.push(`${e.type}${e.midi}${e.source}`));
    hub.noteOn(60, 'touch');
    hub.noteOn(60, 'mic');
    hub.noteOff(60, 'touch');
    expect([...hub.active]).toEqual([60]);
    hub.releaseAll('mic');
    expect(hub.active.size).toBe(0);
    expect(events).toEqual(['on60touch', 'on60mic', 'off60touch', 'off60mic']);
  });
  it('ignoriert doppelte Ereignisse', () => {
    const hub = new NoteHub();
    let n = 0;
    hub.subscribe(() => n++);
    hub.noteOn(60, 'touch');
    hub.noteOn(60, 'touch');
    hub.noteOff(61, 'touch');
    expect(n).toBe(1);
  });
});

describe('MonoNoteTracker', () => {
  it('startet Note erst nach stabilen Frames und beendet sie bei Stille', () => {
    const hub = new NoteHub();
    const t = new MonoNoteTracker(hub, () => 440);
    t.push(pitch(440));
    t.push(pitch(440));
    expect(hub.active.size).toBe(0);
    t.push(pitch(440));
    expect([...hub.active]).toEqual([69]);
    for (let i = 0; i < 6; i++) t.push(pitch(0, 0, 0));
    expect(hub.active.size).toBe(0);
  });
  it('wechselt die Note', () => {
    const hub = new NoteHub();
    const t = new MonoNoteTracker(hub, () => 440);
    for (let i = 0; i < 3; i++) t.push(pitch(440));
    for (let i = 0; i < 3; i++) t.push(pitch(493.88));
    expect([...hub.active]).toEqual([71]);
  });
  it('berücksichtigt den Kammerton', () => {
    const hub = new NoteHub();
    const t = new MonoNoteTracker(hub, () => 415);
    for (let i = 0; i < 3; i++) t.push(pitch(415));
    expect([...hub.active]).toEqual([69]);
  });
});
