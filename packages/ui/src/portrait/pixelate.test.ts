import { describe, expect, it } from 'vitest';
import { PORTRAIT_ART, composePortrait, paintFrame, pixelate, type Rgba } from './pixelate';

function solid(width: number, height: number, rgba: [number, number, number, number]): Rgba {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) data.set(rgba, i * 4);
  return { width, height, data };
}

const pixel = (image: Rgba, x: number, y: number) => {
  const i = (y * image.width + x) * 4;
  return [...image.data.subarray(i, i + 4)];
};

describe('портрет (Р38)', () => {
  it('118×118 ближайшим соседом: цвета исходника без сглаживания', () => {
    // Левая половина красная, правая синяя: на границе нет промежуточных цветов.
    const source = solid(400, 400, [255, 0, 0, 255]);
    for (let y = 0; y < 400; y += 1) {
      for (let x = 200; x < 400; x += 1) source.data.set([0, 0, 255, 255], (y * 400 + x) * 4);
    }
    const art = pixelate(source);
    expect(art.width).toBe(PORTRAIT_ART);
    const colors = new Set<string>();
    for (let i = 0; i < art.data.length; i += 4) colors.add(art.data.subarray(i, i + 4).join());
    expect(colors).toEqual(new Set(['255,0,0,255', '0,0,255,255']));
    expect(pixel(art, 58, 10)).toEqual([255, 0, 0, 255]);
    expect(pixel(art, 59, 10)).toEqual([0, 0, 255, 255]);
  });

  it('вытянутая картинка вписывается, поля прозрачные', () => {
    const art = pixelate(solid(100, 200, [10, 20, 30, 255]));
    expect(pixel(art, 0, 60)).toEqual([0, 0, 0, 0]);
    expect(pixel(art, 59, 0)).toEqual([10, 20, 30, 255]);
    expect(pixel(art, 59, 117)).toEqual([10, 20, 30, 255]);
  });

  it('128×128: обводка 5 px внутри, персонаж — в 118×118', () => {
    const portrait = composePortrait(solid(50, 50, [200, 200, 200, 255]), '#263751');
    expect(portrait.width).toBe(128);
    expect(pixel(portrait, 0, 0)).toEqual([0x26, 0x37, 0x51, 255]);
    expect(pixel(portrait, 4, 64)).toEqual([0x26, 0x37, 0x51, 255]);
    expect(pixel(portrait, 5, 64)).toEqual([200, 200, 200, 255]);
    expect(pixel(portrait, 122, 64)).toEqual([200, 200, 200, 255]);
    expect(pixel(portrait, 123, 127)).toEqual([0x26, 0x37, 0x51, 255]);

    const red = paintFrame(portrait, '#8C3528');
    expect(pixel(red, 127, 0)).toEqual([0x8c, 0x35, 0x28, 255]);
    expect(pixel(red, 64, 64)).toEqual([200, 200, 200, 255]);
  });
});
