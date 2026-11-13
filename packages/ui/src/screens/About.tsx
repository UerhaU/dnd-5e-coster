import { Link } from 'react-router';
import { Icon } from '../components/Icon';
import { Screen, Toolbar } from '../components/Screen';
import { ICON_ATTRIBUTION } from '../icons/icon-attribution';
import oflAlegreya from '../theme/fonts/OFL-alegreya.txt?raw';
import oflAlegreyaSans from '../theme/fonts/OFL-alegreyasans.txt?raw';

// «О программе → Лицензии»: шрифты (SIL OFL 1.1) и иконки (CC BY 3.0) обязаны
// указываться в программе (Р86, Р87). Тексты лицензий встроены — интернет не нужен.

export function About() {
  return (
    <Screen
      className="about-screen"
      toolbar={<Toolbar back={{ to: '/', label: 'Главное меню' }} path={['О программе']} />}
    >
      <main className="page page--reading">
        <span className="eyebrow">О программе</span>
        <h1>Костёр</h1>
        <p>
          Портативная программа для игры в Dungeons &amp; Dragons 5e (редакция 2014 года) на русском
          языке. Стиль оформления — «Гравюра».
        </p>
        <p>
          <Link to="/about/components">Образцы компонентов и их состояний</Link>
        </p>

        <h2 id="licenses">Лицензии</h2>

        <section className="license" aria-labelledby="license-fonts">
          <h3 id="license-fonts">Шрифты</h3>
          <p>
            <b>Alegreya</b> — заголовки и числа; <b>Alegreya Sans</b> — текст. Авторы — Juan Pablo
            del Peral, Huerta Tipográfica (The Alegreya Project Authors). Лицензия — SIL Open Font
            License 1.1. Шрифты встроены в программу.
          </p>
          <details>
            <summary>Текст лицензии Alegreya</summary>
            <pre className="license__text">{oflAlegreya}</pre>
          </details>
          <details>
            <summary>Текст лицензии Alegreya Sans</summary>
            <pre className="license__text">{oflAlegreyaSans}</pre>
          </details>
        </section>

        <section className="license" aria-labelledby="license-icons">
          <h3 id="license-icons">
            <Icon name="book" /> Иконки
          </h3>
          <p>
            Иконки — <b>Game-icons.net</b>, авторы Lorc и Delapouite. Лицензия — Creative Commons
            Attribution 3.0 (CC BY 3.0), https://creativecommons.org/licenses/by/3.0/. Изменения:
            удалён фон, цвет приведён к цвету текста.
          </p>
          <details>
            <summary>Все использованные иконки ({ICON_ATTRIBUTION.length})</summary>
            <ul className="license__list" data-testid="icon-attribution">
              {ICON_ATTRIBUTION.map((icon) => (
                <li key={icon.source}>
                  {icon.title} — {icon.author}, {icon.source}
                </li>
              ))}
            </ul>
          </details>
        </section>

        <section className="license" aria-labelledby="license-art">
          <h3 id="license-art">Иллюстрация главного меню</h3>
          <p>
            Гравюра главного меню создана для программы на этапе дизайна Д1 (генерация изображения,
            комплект design/d1).
          </p>
        </section>
      </main>
    </Screen>
  );
}
