import { PORTRAIT_FRAME, PORTRAIT_SIZE, type PortraitBorder } from '@koster/shared';

// Простой портрет (Р38): картинка вписывается в 118×118 ближайшим соседом (пиксели
// не сглаживаются), вокруг — обводка 5 px внутри квадрата 128×128. Здесь — чистые
// функции над RGBA: их проверяют тесты без браузера.

/** Сторона места под персонажа: 128 − 2 × 5 = 118. */
export const PORTRAIT_ART = PORTRAIT_SIZE - 2 * PORTRAIT_FRAME;

export interface Rgba {
  width: number;
  height: number;
  /** RGBA построчно, 4 байта на пиксель. */
  data: Uint8ClampedArray;
}

/**
 * Вписать картинку в `size`×`size` ближайшим соседом с сохранением пропорций;
 * поля по краям — прозрачные.
 */
export function pixelate(source: Rgba, size: number = PORTRAIT_ART): Rgba {
  const out = new Uint8ClampedArray(size * size * 4);
  const scale = Math.max(source.width, source.height) / size;
  const width = Math.max(1, Math.round(source.width / scale));
  const height = Math.max(1, Math.round(source.height / scale));
  const left = Math.floor((size - width) / 2);
  const top = Math.floor((size - height) / 2);
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(source.height - 1, Math.floor((y + 0.5) * scale));
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(source.width - 1, Math.floor((x + 0.5) * scale));
      const from = (sy * source.width + sx) * 4;
      out.set(source.data.subarray(from, from + 4), ((top + y) * size + left + x) * 4);
    }
  }
  return { width: size, height: size, data: out };
}

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Перекрасить обводку 5 px готового портрета 128×128 (место персонажа не меняется). */
export function paintFrame(portrait: Rgba, border: PortraitBorder): Rgba {
  const color = [...hexToRgb(border), 255];
  const data = new Uint8ClampedArray(portrait.data);
  const size = portrait.width;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const inFrame =
        x < PORTRAIT_FRAME ||
        y < PORTRAIT_FRAME ||
        x >= size - PORTRAIT_FRAME ||
        y >= size - PORTRAIT_FRAME;
      if (inFrame) data.set(color, (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data };
}

/** Итоговый портрет: персонаж 118×118 в центре, обводка 5 px внутри 128×128. */
export function composePortrait(source: Rgba, border: PortraitBorder): Rgba {
  const art = pixelate(source);
  const data = new Uint8ClampedArray(PORTRAIT_SIZE * PORTRAIT_SIZE * 4);
  for (let y = 0; y < PORTRAIT_ART; y += 1) {
    const from = y * PORTRAIT_ART * 4;
    data.set(
      art.data.subarray(from, from + PORTRAIT_ART * 4),
      ((y + PORTRAIT_FRAME) * PORTRAIT_SIZE + PORTRAIT_FRAME) * 4,
    );
  }
  return paintFrame({ width: PORTRAIT_SIZE, height: PORTRAIT_SIZE, data }, border);
}
