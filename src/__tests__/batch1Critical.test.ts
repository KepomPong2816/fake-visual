import { describe, expect, it } from 'vitest';
import { parseHexToSrgbRgb } from '../avatar/AvatarScene';

describe('Batch 1 critical regressions', () => {
  it('parses chroma hex colors directly into sRGB floats without gamma shift (BUG-28)', () => {
    const [gr, gg, gb] = parseHexToSrgbRgb('#00B140');
    expect(gr).toBeCloseTo(0, 6);
    expect(gg).toBeCloseTo(0xb1 / 255, 6);
    expect(gb).toBeCloseTo(0x40 / 255, 6);

    const [mr, mg, mb] = parseHexToSrgbRgb('#00FF00');
    expect([mr, mg, mb]).toEqual([0, 1, 0]);

    // 3-digit shorthand
    const [sr, sg, sb] = parseHexToSrgbRgb('#0f0');
    expect([sr, sg, sb]).toEqual([0, 1, 0]);

    // Invalid hex falls back to Studio Dark (#0B0E14)
    const [fr, fg, fb] = parseHexToSrgbRgb('not-a-color');
    expect(fr).toBeCloseTo(0x0b / 255, 6);
    expect(fg).toBeCloseTo(0x0e / 255, 6);
    expect(fb).toBeCloseTo(0x14 / 255, 6);
  });
});
