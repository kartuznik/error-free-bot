# Источники и лицензии

Все материалы бесплатные. Каждый файл в `public/audio`, `public/ui` и `public/fonts` восстанавливается скриптом `scripts/build-audio.mjs` из исходников ниже (исходники в репозиторий не входят).

## Звук (Freesound, CC0 1.0)

Лицензия на страницах звуков: [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Брали HQ-превью (mp3) со страницы звука, без входа в аккаунт.

| Файл | Звук | Автор | Источник | Что сделано |
|---|---|---|---|---|
| `rain.webm` / `rain.mp3` | Raining on roof | Duasun | https://freesound.org/people/Duasun/sounds/468024/ | Фрагмент 23.6 с, бесшовная петля (кроссфейд 1.5 с), нормализация громкости, ~22 с |
| `bar.webm` / `bar.mp3` | General Chatter In Bar | squareal | https://freesound.org/people/squareal/sounds/237398/ | Фрагмент 26 с (с 70-й секунды, без пиков), бесшовная петля (кроссфейд 2 с), нормализация, ~24 с |
| `glass.webm` / `glass.mp3` | Glasses Clinking | danhelbling | https://freesound.org/people/danhelbling/sounds/272384/ | 4 отдельных звона по 2.4 с, склеены в один файл-спрайт |
| `door.webm` / `door.mp3` | wood shutter outer door with antique handle lock open close with rattly bunch of keys | kyles | https://freesound.org/people/kyles/sounds/450380/ | Первые 3.6 с, затухание в конце |

Кодирование: Opus в WebM (основной формат) и MP3 (запасной для браузеров без Opus). Инструмент: ffmpeg через devDependency `ffmpeg-static`.

## Текстура деревянных табличек (CC0 1.0)

- ambientCG, [Wood051](https://ambientcg.com/view?id=Wood051), лицензия CC0 1.0.
- Использована карта цвета `Wood051_1K-JPG_Color.jpg`, уменьшена до 512 px и пережата в `public/ui/wood.jpg` (меньше 60 КБ).

## Шрифты (SIL Open Font License 1.1)

Свои копии woff2 лежат в `public/fonts`, подключены только подмножества latin и cyrillic и только нужные начертания. Внешних запросов за шрифтами при открытии сайта нет.

| Шрифт | Начертание | Где используется | Источник | Лицензия |
|---|---|---|---|---|
| Literata | 400 | Субтитры бармена, текст страницы «Как это сделано», чек | [Google Fonts](https://fonts.google.com/specimen/Literata) | OFL 1.1, текст в `public/fonts/OFL-Literata.txt` |
| Literata | 600 | Выжженные буквы на деревянных табличках (v6) | [Google Fonts](https://fonts.google.com/specimen/Literata), статический woff2 из @fontsource | OFL 1.1, текст в `public/fonts/OFL-Literata.txt` |
| Manrope | 600 | Подписи (капсула, «БАРМЕН»), заголовки, шапка чека | [Google Fonts](https://fonts.google.com/specimen/Manrope) | OFL 1.1, текст в `public/fonts/OFL-Manrope.txt` |

Шрифты Inter, Inter Tight и JetBrains Mono из прошлых версий удалены: чек и страница «Как это сделано» теперь набраны Literata и Manrope.

## Справочные материалы дизайна

- Объём табличек (светлая кромка сверху, тёмная снизу, двойная тень): идея из статьи [Tactile skeuomorphic buttons, Vibe Design Tips](https://vibedesign.tips/001-skeuomorphic-buttons/). Код написан заново, чужой код не копировался.


