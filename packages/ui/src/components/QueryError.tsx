import { ApiError } from '@koster/shared';
import { ErrorBlock } from './Feedback';

/** Сообщение об ошибке запроса: текст сервера, если он есть. */
export function QueryError({ error }: { error: Error }) {
  if (error instanceof ApiError && error.code === 'not_found') {
    return <ErrorBlock title="Не найдено." />;
  }
  return <ErrorBlock title="Не удалось загрузить">{error.message}</ErrorBlock>;
}
