import { PORTRAIT_SIZE } from '@koster/shared';
import { HttpError } from '../errors';

// Простой портрет (Р38): интерфейс присылает итоговый PNG 128×128 с обводкой. Сервер
// проверяет, что это PNG нужного размера (заголовок IHDR), и хранит его в user.db.

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG из base64; не PNG или не 128×128 — 400. */
export function parsePortraitPng(base64: string): Buffer {
  const png = Buffer.from(base64, 'base64');
  const isPng =
    png.length > 24 &&
    png.subarray(0, 8).equals(PNG_SIGNATURE) &&
    png.subarray(12, 16).toString('latin1') === 'IHDR';
  if (!isPng) throw new HttpError('bad_request', 'Портрет должен быть файлом PNG');
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (width !== PORTRAIT_SIZE || height !== PORTRAIT_SIZE) {
    throw new HttpError(
      'bad_request',
      `Портрет должен быть ${PORTRAIT_SIZE}×${PORTRAIT_SIZE}, а не ${width}×${height}`,
    );
  }
  return png;
}
