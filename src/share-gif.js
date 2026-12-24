// Turns small RGBA frames into a looping GIF: one shared palette, unchanged
// pixels left out of each frame, and every pixel scaled up by a whole number
// so the art stays crisp in chat apps.
import * as gifencModule from 'gifenc';

// Node loads the CommonJS build, Vite the ES one.
const { GIFEncoder, quantize, applyPalette } = gifencModule.GIFEncoder ? gifencModule : gifencModule.default;

// `samples` are frames the palette is picked from; `keep` lists colours
// (0xrrggbb) it must hold exactly.
export function createGif(w, h, scale, samples, keep = []) {
  const all = new Uint8ClampedArray(samples.length * w * h * 4);
  samples.forEach((f, i) => all.set(f, i * w * h * 4));
  const exact = [...new Set(keep)].map((c) => [c >> 16, (c >> 8) & 255, c & 255]);
  const palette = [...quantize(all, 255 - exact.length), ...exact];
  while (palette.length < 256) palette.push([0, 0, 0]);
  const CLEAR = 255; // palette slot that means "same as the frame before"
  const gif = GIFEncoder();
  let prev = null;

  return {
    add(rgba, ms) {
      const idx = applyPalette(rgba, palette.slice(0, CLEAR));
      const W = w * scale;
      const out = new Uint8Array(W * h * scale);
      for (let y = 0; y < h; y++) {
        const row = y * scale * W;
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          const v = prev && prev[i] === idx[i] ? CLEAR : idx[i];
          out.fill(v, row + x * scale, row + (x + 1) * scale);
        }
        for (let k = 1; k < scale; k++) out.copyWithin(row + k * W, row, row + W);
      }
      gif.writeFrame(out, W, h * scale, {
        // The first palette becomes the GIF's global one.
        palette: prev ? null : palette,
        delay: ms,
        repeat: 0,
        transparent: !!prev,
        transparentIndex: CLEAR,
        dispose: 1, // keep the picture and draw the next frame on top
      });
      prev = idx;
    },
    finish() {
      gif.finish();
      return gif.bytes();
    },
  };
}
