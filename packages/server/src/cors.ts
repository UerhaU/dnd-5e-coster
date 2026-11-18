import type { FastifyInstance } from 'fastify';

const ALLOWED_METHODS = 'GET, POST, PATCH, PUT, DELETE';

/**
 * Разрешает чтение ответов только окну самой программы.
 * Остальные источники (например, страницы в браузере) ответ не прочитают.
 * Окно (`app://koster`) и сервер (`http://127.0.0.1`) — разные источники, поэтому
 * запросы с телом JSON, PATCH, PUT и DELETE браузер сначала проверяет запросом OPTIONS.
 */
export function registerCors(server: FastifyInstance, allowedOrigins: readonly string[]): void {
  server.addHook('onSend', async (request, reply) => {
    const origin = request.headers.origin;

    if (origin !== undefined && allowedOrigins.includes(origin)) {
      reply.header('Access-Control-Allow-Origin', origin);
    }
    reply.header('Vary', 'Origin');
  });

  server.options('/api/*', async (request, reply) => {
    const origin = request.headers.origin;
    if (origin !== undefined && allowedOrigins.includes(origin)) {
      reply.header('Access-Control-Allow-Methods', ALLOWED_METHODS);
      reply.header('Access-Control-Allow-Headers', 'Content-Type');
      reply.header('Access-Control-Max-Age', '600');
    }
    return reply.status(204).send();
  });
}
