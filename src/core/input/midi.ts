/**
 * Web MIDI input (Chrome/Android). Handles note on/off and the sustain pedal (CC 64):
 * while the pedal is down, released keys keep sounding until the pedal goes up.
 */
import type { NoteHub } from './hub';

export class MidiInput {
  private access: MIDIAccess | null = null;
  private pedal = false;
  private pressed = new Set<number>();
  private sustained = new Set<number>();
  devices: string[] = [];
  onDevicesChange: ((names: string[]) => void) | null = null;

  constructor(private hub: NoteHub) {}

  static get supported(): boolean {
    return typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;
  }

  async start(): Promise<void> {
    if (!MidiInput.supported) throw new Error('Web MIDI wird von diesem Browser nicht unterstützt.');
    this.access = await navigator.requestMIDIAccess();
    this.bind();
    this.access.onstatechange = () => this.bind();
  }

  stop(): void {
    if (this.access) {
      for (const input of this.access.inputs.values()) input.onmidimessage = null;
      this.access.onstatechange = null;
    }
    this.access = null;
    this.hub.releaseAll('midi');
    this.pressed.clear();
    this.sustained.clear();
    this.devices = [];
    this.onDevicesChange?.(this.devices);
  }

  private bind() {
    if (!this.access) return;
    this.devices = [];
    for (const input of this.access.inputs.values()) {
      input.onmidimessage = (e) => this.handle(e.data);
      this.devices.push(input.name ?? 'MIDI-Gerät');
    }
    this.onDevicesChange?.(this.devices);
  }

  private handle(data: Uint8Array | null) {
    if (!data || data.length < 2) return;
    const status = data[0] & 0xf0;
    const d1 = data[1];
    const d2 = data[2] ?? 0;
    if (status === 0x90 && d2 > 0) {
      this.pressed.add(d1);
      this.sustained.delete(d1);
      this.hub.noteOn(d1, 'midi', d2 / 127);
    } else if (status === 0x80 || (status === 0x90 && d2 === 0)) {
      this.pressed.delete(d1);
      if (this.pedal) this.sustained.add(d1);
      else this.hub.noteOff(d1, 'midi');
    } else if (status === 0xb0 && d1 === 64) {
      this.pedal = d2 >= 64;
      if (!this.pedal) {
        for (const n of this.sustained) if (!this.pressed.has(n)) this.hub.noteOff(n, 'midi');
        this.sustained.clear();
      }
    }
  }
}
