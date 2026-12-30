import { createApiClient, REFERENCE_LIST_CATEGORIES, type TableExport } from '@koster/shared';
import { Tabletop, TableContext } from './screens/Tabletop';
import { LocalBattle } from './screens/LocalBattle';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { createHashRouter, RouterProvider } from 'react-router';
import { ApiProvider } from './api/api-context';
import { About } from './screens/About';
import { CharacterCreator } from './screens/CharacterCreator';
import { CharacterList } from './screens/CharacterList';
import { CharacterSheet } from './screens/CharacterSheet';
import { ComponentGallery } from './screens/ComponentGallery';
import { EntityCard } from './screens/EntityCard';
import { ItemList } from './screens/ItemList';
import { RaceList } from './screens/RaceList';
import { Loadout } from './screens/Loadout';
import { LevelUp } from './screens/LevelUp';
import { MainMenu } from './screens/MainMenu';
import { ReferenceHome } from './screens/ReferenceHome';
import { ReferenceLayout } from './screens/ReferenceLayout';
import { ReferenceList } from './screens/ReferenceList';
import { SpellList } from './screens/SpellList';
import './theme/fonts.css';
import './theme/tokens.css';
import './theme/base.css';
import './theme/components.css';
import './theme/screens.css';
import './theme/night.css';

export interface AppProps {
  /** Возвращает адрес встроенного сервера. Окно получает его от главного процесса. */
  getServerUrl: () => Promise<string>;
  exportTable: TableExport;
}

// Адреса экранов — после `#`: окно открыто как app://koster/index.html (Р44),
// и обновление страницы не должно искать на диске файл `/reference`.
const router = createHashRouter([
  { path: '/', element: <MainMenu /> },
  { path: '/tabletop', element: <Tabletop /> },
  { path: '/battle', element: <LocalBattle /> },
  {
    // Справочник: общая раскладка — поиск по всему справочнику и категории слева.
    element: <ReferenceLayout />,
    children: [
      { path: '/reference', element: <ReferenceHome /> },
      { path: '/reference/spell', element: <SpellList /> },
      { path: '/reference/item', element: <ItemList /> },
      { path: '/reference/race', element: <RaceList /> },
      // Справочные категории этапа 3: один экран списка; `key` — новый экран на категорию.
      ...REFERENCE_LIST_CATEGORIES.map((category) => ({
        path: `/reference/${category}`,
        element: <ReferenceList key={category} category={category} />,
      })),
      { path: '/reference/entity/:id', element: <EntityCard /> },
    ],
  },
  { path: '/characters', element: <CharacterList /> },
  { path: '/characters/:id', element: <CharacterSheet /> },
  { path: '/characters/:id/equipment', element: <Loadout /> },
  { path: '/characters/:id/level-up', element: <LevelUp /> },
  { path: '/characters/:id/edit', element: <CharacterCreator /> },
  { path: '/about', element: <About /> },
  { path: '/about/components', element: <ComponentGallery /> },
]);

/** Приложение: общий клиент API, TanStack Query и роутер. Стиль «Гравюра» (Р86, Р87). */
export function App({ getServerUrl, exportTable }: AppProps) {
  const [client] = useState(() => createApiClient(getServerUrl));
  const [queryClient] = useState(
    () =>
      new QueryClient({
        // Каталог не меняется, пока программа работает (Р21): данные не устаревают.
        defaultOptions: { queries: { staleTime: Infinity, retry: 1 } },
      }),
  );

  return (
    <ApiProvider client={client}>
      <QueryClientProvider client={queryClient}>
        <TableContext.Provider value={exportTable}>
          <RouterProvider router={router} />
        </TableContext.Provider>
      </QueryClientProvider>
    </ApiProvider>
  );
}
