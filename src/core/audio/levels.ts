/**
 * Level thresholds for the microphone signal (RMS, linear full scale).
 *
 * Phones deliver the raw signal without automatic gain and with a lot of headroom: a loudly played
 * piano at the music stand reaches only about −30…−40 dBFS, a decaying treble tone falls below
 * −60 dBFS within half a second, and the background noise lies around −85…−90 dBFS (measured on an
 * Android phone with an upright piano). The clarity check (periodicity) separates tones from noise,
 * so the level gates only have to keep out the noise floor.
 */

/** a tone this loud can still be measured (≈ −70 dBFS) */
export const SIGNAL_RMS = 0.0003;
/** a new note must be at least this loud (≈ −60 dBFS), so fading neighbours don't start notes */
export const ONSET_RMS = 0.001;

export const toDb = (rms: number) => (rms > 0 ? 20 * Math.log10(rms) : -Infinity);
