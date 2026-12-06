// Small classifier of the drum detector: two hidden layers, plain loops. The
// weights come from scripts/live-drum-net (see the header of drumNetWeights.ts).

export interface DrumNetLayer {
  inputs: number;
  outputs: number;
  /** [outputs][inputs] row by row. */
  weights: Float32Array;
  bias: Float32Array;
}

export function decodeDrumNetLayer(inputs: number, outputs: number, scale: number, base64: string): DrumNetLayer {
  const binary = atob(base64);
  const read = (index: number) => {
    const value = binary.charCodeAt(index * 2) | (binary.charCodeAt(index * 2 + 1) << 8);
    return (value > 32767 ? value - 65536 : value) * scale;
  };
  return {
    inputs,
    outputs,
    weights: Float32Array.from({ length: inputs * outputs }, (_, i) => read(i)),
    bias: Float32Array.from({ length: outputs }, (_, i) => read(inputs * outputs + i)),
  };
}

export class DrumNet {
  private readonly layers: readonly DrumNetLayer[];
  private readonly buffers: readonly Float32Array[];

  constructor(layers: readonly DrumNetLayer[]) {
    this.layers = layers;
    this.buffers = layers.map((layer) => new Float32Array(layer.outputs));
  }

  /** Probabilities of the output classes; the returned array is reused. */
  run(input: Float32Array): Float32Array {
    let current = input;
    this.layers.forEach(({ inputs, outputs, weights, bias }, index) => {
      const out = this.buffers[index];
      const last = index === this.layers.length - 1;
      for (let o = 0; o < outputs; o += 1) {
        let sum = bias[o];
        const row = o * inputs;
        for (let i = 0; i < inputs; i += 1) sum += weights[row + i] * current[i];
        out[o] = last ? 1 / (1 + Math.exp(-sum)) : sum > 0 ? sum : 0;
      }
      current = out;
    });
    return current;
  }
}
