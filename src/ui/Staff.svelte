<script lang="ts">
  import { keyScale, noteName, spelledToMidi, type Key, type SpelledPitch } from '../core/theory/notes';

  // VexFlow incl. music font is large: load it lazily so the app shell starts fast
  type VF = typeof import('vexflow/bravura');
  let vf = $state<VF | null>(null);

  interface Props {
    /** notes to show as one chord (on the grand staff split at middle C onto both staves) */
    notes: SpelledPitch[];
    keySig?: Key | null;
    /** grand staff, or a single staff with one clef */
    clef?: 'grand' | 'treble' | 'bass';
    height?: number;
  }

  let { notes, keySig = null, clef = 'grand', height }: Props = $props();
  const h = $derived(height ?? (clef === 'grand' ? 230 : 140));

  let el: HTMLDivElement;
  let width = $state(0);
  let fontsReady = $state(false);

  $effect(() => {
    import('vexflow/bravura').then(async (m) => {
      await document.fonts.load('30px Bravura').catch(() => {});
      vf = m;
      fontsReady = true;
    });
  });

  const ACC: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 0: 'n', 1: '#', 2: '##' };

  function vexKey(n: SpelledPitch): string {
    return `${n.letter.toLowerCase()}${n.acc ? ACC[n.acc] : ''}/${n.octave}`;
  }

  function keySpec(k: Key): string {
    return noteName(k.tonic, 'en', true) + (k.mode === 'minor' ? 'm' : '');
  }

  function draw(VF: VF, target: HTMLDivElement, w: number, list: SpelledPitch[], key: Key | null, which: 'grand' | 'treble' | 'bass') {
    const { Accidental, Formatter, Renderer, Stave, StaveConnector, StaveNote, Voice } = VF;
    target.innerHTML = '';
    const renderer = new Renderer(target, Renderer.Backends.SVG);
    renderer.resize(w, h);
    const ctx = renderer.getContext();
    const grand = which === 'grand';
    const x = grand ? 22 : 8; // room for the brace
    const staveW = w - x - 8;
    const staves: { stave: InstanceType<VF['Stave']>; clef: 'treble' | 'bass' }[] = grand
      ? [
          { stave: new Stave(x, 10, staveW).addClef('treble'), clef: 'treble' },
          { stave: new Stave(x, 110, staveW).addClef('bass'), clef: 'bass' },
        ]
      : [{ stave: new Stave(x, 20, staveW).addClef(which), clef: which }];
    if (key) for (const s of staves) s.stave.addKeySignature(keySpec(key));
    // place the chord in the middle of the free space after clef and key signature
    const afterClef = Math.max(...staves.map((s) => s.stave.getNoteStartX()));
    const start = afterClef + Math.max(0, (x + staveW - afterClef) / 2 - 40);
    for (const s of staves) s.stave.setNoteStartX(start).setContext(ctx).draw();
    if (grand) {
      const [treble, bass] = staves.map((s) => s.stave);
      new StaveConnector(treble, bass).setType('brace').setContext(ctx).draw();
      new StaveConnector(treble, bass).setType('singleLeft').setContext(ctx).draw();
      new StaveConnector(treble, bass).setType('singleRight').setContext(ctx).draw();
    }

    const keyAcc = new Map(key ? keyScale(key).map((n) => [n.letter, n.acc]) : []);
    const sorted = [...list].sort((a, b) => spelledToMidi(a) - spelledToMidi(b));
    const groups: [SpelledPitch[], InstanceType<VF['Stave']>, string][] = grand
      ? [
          [sorted.filter((n) => spelledToMidi(n) >= 60), staves[0].stave, 'treble'],
          [sorted.filter((n) => spelledToMidi(n) < 60), staves[1].stave, 'bass'],
        ]
      : [[sorted, staves[0].stave, which]];
    const voices: [InstanceType<VF['Voice']>, InstanceType<VF['Stave']>][] = [];
    for (const [group, stave, clef] of groups) {
      if (group.length === 0) continue;
      const note = new StaveNote({ keys: group.map(vexKey), duration: 'w', clef });
      group.forEach((n, i) => {
        if (n.acc !== (keyAcc.get(n.letter) ?? 0)) note.addModifier(new Accidental(ACC[n.acc]), i);
      });
      const voice = new Voice({ numBeats: 4, beatValue: 4 }).setMode(Voice.Mode.SOFT).addTickables([note]);
      voices.push([voice, stave]);
    }
    if (voices.length) {
      const fmt = new Formatter();
      for (const [v] of voices) fmt.joinVoices([v]);
      fmt.format(
        voices.map(([v]) => v),
        80,
      );
      for (const [v, s] of voices) v.draw(ctx, s);
    }
  }

  $effect(() => {
    if (!el || width < 50 || !fontsReady || !vf) return;
    draw(vf, el, width, notes, keySig, clef);
  });
</script>

<div class="staff" bind:clientWidth={width}>
  <div bind:this={el} style:height="{h}px"></div>
</div>

<style>
  .staff {
    background: #f4f1ea;
    color: #111;
    border-radius: 10px;
    padding: 4px 0;
    overflow: hidden;
  }
</style>
