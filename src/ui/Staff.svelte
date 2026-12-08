<script lang="ts">
  import { keyScale, noteName, spelledToMidi, type Key, type SpelledPitch } from '../core/theory/notes';

  // VexFlow incl. music font is large: load it lazily so the app shell starts fast
  type VF = typeof import('vexflow/bravura');
  let vf = $state<VF | null>(null);

  interface Props {
    /** notes to show as one chord (split at middle C onto both staves) */
    notes: SpelledPitch[];
    keySig?: Key | null;
    height?: number;
  }

  let { notes, keySig = null, height = 230 }: Props = $props();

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

  function draw(VF: VF, target: HTMLDivElement, w: number, list: SpelledPitch[], key: Key | null) {
    const { Accidental, Formatter, Renderer, Stave, StaveConnector, StaveNote, Voice } = VF;
    target.innerHTML = '';
    const renderer = new Renderer(target, Renderer.Backends.SVG);
    renderer.resize(w, height);
    const ctx = renderer.getContext();
    const x = 22; // room for the brace
    const staveW = w - x - 8;
    const treble = new Stave(x, 10, staveW).addClef('treble');
    const bass = new Stave(x, 110, staveW).addClef('bass');
    if (key) {
      treble.addKeySignature(keySpec(key));
      bass.addKeySignature(keySpec(key));
    }
    // place the chord in the middle of the free space after clef and key signature
    const afterClef = Math.max(treble.getNoteStartX(), bass.getNoteStartX());
    const start = afterClef + Math.max(0, (x + staveW - afterClef) / 2 - 40);
    treble.setNoteStartX(start);
    bass.setNoteStartX(start);
    treble.setContext(ctx).draw();
    bass.setContext(ctx).draw();
    new StaveConnector(treble, bass).setType('brace').setContext(ctx).draw();
    new StaveConnector(treble, bass).setType('singleLeft').setContext(ctx).draw();
    new StaveConnector(treble, bass).setType('singleRight').setContext(ctx).draw();

    const keyAcc = new Map(key ? keyScale(key).map((n) => [n.letter, n.acc]) : []);
    const sorted = [...list].sort((a, b) => spelledToMidi(a) - spelledToMidi(b));
    const groups: [SpelledPitch[], InstanceType<VF['Stave']>, string][] = [
      [sorted.filter((n) => spelledToMidi(n) >= 60), treble, 'treble'],
      [sorted.filter((n) => spelledToMidi(n) < 60), bass, 'bass'],
    ];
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
    draw(vf, el, width, notes, keySig);
  });
</script>

<div class="staff" bind:clientWidth={width}>
  <div bind:this={el} style:height="{height}px"></div>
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
