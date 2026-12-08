/// <reference path="./worklet-env.d.ts" />
/**
 * Audio thread: only collects microphone samples in blocks and forwards them to the analysis
 * worker through a MessagePort. No analysis here, so the audio thread never overruns.
 */

const BLOCK = 1024;

class CaptureProcessor extends AudioWorkletProcessor {
  private out: MessagePort | null = null;
  private block = new Float32Array(BLOCK);
  private fill = 0;

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent) => {
      if (e.data?.type === 'connect') this.out = e.data.port as MessagePort;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    const channel = inputs[0]?.[0];
    if (!channel || !this.out) return true;
    let i = 0;
    while (i < channel.length) {
      const n = Math.min(channel.length - i, BLOCK - this.fill);
      this.block.set(channel.subarray(i, i + n), this.fill);
      this.fill += n;
      i += n;
      if (this.fill === BLOCK) {
        this.out.postMessage(this.block, [this.block.buffer]);
        this.block = new Float32Array(BLOCK);
        this.fill = 0;
      }
    }
    return true;
  }
}

registerProcessor('capture-processor', CaptureProcessor);
