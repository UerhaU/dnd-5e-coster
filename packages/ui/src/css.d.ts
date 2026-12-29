// Стили подключаются импортом; файлы CSS собирает Vite.
declare module '*.css';

// Картинки темы: Vite кладёт файл в сборку и возвращает его адрес.
declare module '*.png' {
  const url: string;
  export default url;
}

declare module '*.webp' {
  const url: string;
  export default url;
}

// Тексты лицензий: Vite встраивает содержимое файла строкой (`?raw`).
declare module '*.txt?raw' {
  const text: string;
  export default text;
}
