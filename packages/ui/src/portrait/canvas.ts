import { PORTRAIT_SIZE, type PortraitBorder } from '@koster/shared';
import { composePortrait, paintFrame, type Rgba } from './pixelate';

// Браузерная часть портрета: прочитать файл в RGBA, собрать PNG (base64) через canvas.

/** Форматы загрузки (Р38; JPG и WebP — часть Г3). */
export const PORTRAIT_ACCEPT = 'image/png,image/jpeg,image/webp';
/** Больше — не читаем: портрет всё равно 128×128. */
export const PORTRAIT_MAX_BYTES = 20 * 1024 * 1024;

async function decode(blob: Blob): Promise<Rgba> {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas недоступен');
    context.drawImage(bitmap, 0, 0);
    const image = context.getImageData(0, 0, bitmap.width, bitmap.height);
    return { width: image.width, height: image.height, data: image.data };
  } finally {
    bitmap.close();
  }
}

function toBase64Png(image: Rgba): string {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas недоступен');
  const data = new ImageData(image.width, image.height);
  data.data.set(image.data);
  context.putImageData(data, 0, 0);
  return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length);
}

function base64ToBlob(png: string): Blob {
  const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: 'image/png' });
}

/** Файл игрока → PNG 128×128 с обводкой (base64). Ошибка — с понятным текстом. */
export async function portraitFromFile(file: File, border: PortraitBorder): Promise<string> {
  if (!PORTRAIT_ACCEPT.split(',').includes(file.type)) {
    throw new Error('Нужен файл PNG, JPG или WebP');
  }
  if (file.size > PORTRAIT_MAX_BYTES) throw new Error('Файл больше 20 МБ');
  let source: Rgba;
  try {
    source = await decode(file);
  } catch {
    throw new Error('Не удалось прочитать картинку');
  }
  return toBase64Png(composePortrait(source, border));
}

/** Сохранённый портрет с другим цветом обводки. */
export async function recolorPortrait(png: string, border: PortraitBorder): Promise<string> {
  const image = await decode(base64ToBlob(png));
  if (image.width !== PORTRAIT_SIZE || image.height !== PORTRAIT_SIZE) {
    throw new Error('Портрет повреждён: размер не 128×128');
  }
  return toBase64Png(paintFrame(image, border));
}
