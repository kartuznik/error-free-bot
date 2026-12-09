# Источники и лицензии

Все материалы бесплатные. Каждый файл в `public/audio` и `public/fonts` восстанавливается скриптом `scripts/build-audio.mjs` из исходников ниже (исходники в репозиторий не входят).

## Звук (Freesound, CC0 1.0)

Лицензия на страницах звуков: [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Брали HQ-превью (mp3) со страницы звука, без входа в аккаунт.

| Файл | Звук | Автор | Источник | Что сделано |
|---|---|---|---|---|
| `rain.webm` / `rain.mp3` | Raining on roof | Duasun | https://freesound.org/people/Duasun/sounds/468024/ | Фрагмент 23.6 с, бесшовная петля (кроссфейд 1.5 с), нормализация громкости, ~22 с |
| `bar.webm` / `bar.mp3` | General Chatter In Bar | squareal | https://freesound.org/people/squareal/sounds/237398/ | Фрагмент 26 с (с 70-й секунды, без пиков), бесшовная петля (кроссфейд 2 с), нормализация, ~24 с |
| `glass.webm` / `glass.mp3` | Glasses Clinking | danhelbling | https://freesound.org/people/danhelbling/sounds/272384/ | 4 отдельных звона по 2.4 с, склеены в один файл-спрайт |
| `door.webm` / `door.mp3` | Door Open Close Heavy Wooden Medium Creak Seal Theatre (деревянная дверь, v7) | LampEight | https://freesound.org/people/LampEight/sounds/402464/ | Первые 2.85 с (дверь открывается), затухание в конце |
| `door.webm` / `door.mp3` | shop_door_bell.wav (колокольчик над дверью, v7) | 3bagbrew | https://freesound.org/people/3bagbrew/sounds/57743/ | Первые 3 с, тише на 5 дБ, вступает через 0.35 с после начала двери; обе дорожки смешаны в один файл `door` |

Кодирование: Opus в WebM (основной формат) и MP3 (запасной для браузеров без Opus). Инструмент: ffmpeg через devDependency `ffmpeg-static`.

## Шрифты (SIL Open Font License 1.1)

Свои копии woff2 лежат в `public/fonts`, подключены только подмножества latin и cyrillic и только нужные начертания. Внешних запросов за шрифтами при открытии сайта нет.

| Шрифт | Начертание | Где используется | Источник | Лицензия |
|---|---|---|---|---|
| Literata | 400 | Субтитры бармена, текст страницы «Как это сделано», чек | [Google Fonts](https://fonts.google.com/specimen/Literata) | OFL 1.1, текст в `public/fonts/OFL-Literata.txt` |
| Literata | 600 | Кнопки: тёмные, с латунной рамкой, капитель в разрядку (v7) | [Google Fonts](https://fonts.google.com/specimen/Literata), статический woff2 из @fontsource | OFL 1.1, текст в `public/fonts/OFL-Literata.txt` |
| Manrope | 600 | Подписи («Заказ N из 4», «БАРМЕН»), заголовки, шапка чека | [Google Fonts](https://fonts.google.com/specimen/Manrope) | OFL 1.1, текст в `public/fonts/OFL-Manrope.txt` |

Шрифты Inter, Inter Tight и JetBrains Mono из прошлых версий удалены: чек и страница «Как это сделано» теперь набраны Literata и Manrope.

## Дизайн кнопок и вариантов (v7)

Строчки барного меню с римскими номерами и тонкой латунной линией: собственная вёрстка, без чужого кода и без изображений.

## Видео и картинки бара (`public/bar/*`)

Статичные jpg и короткие петли webm/mp4 для сцены бара. Для каждого файла ниже — инструмент, которым он сделан. Где источник в `AI_WORKLOG.md` и `docs/` не указан, стоит «недоступно». Лицензии и условия сторонних сервисов здесь не пересказываются: они зависят от тарифа и правил сервиса на момент генерации.

### Цикл ожидания с пустым бокалом (v7)

| Файл | Инструмент / цепочка |
|---|---|
| `final_1280.jpg`, `final_1280.webm`, `final_1280.mp4` | Кадр отредактирован в чате Qwen; оживлён на [wan.video](https://wan.video) (бесплатный план); водяные знаки убраны; петля «вперёд-назад» собрана в ffmpeg. То же содержимое, что в `botobar_idle_v2.zip` (сверка SHA-256 на этапе 13). |
| `final_m.jpg`, `final_m.webm`, `final_m.mp4` | Та же цепочка, мобильный кадр. |

### Остальные файлы сцены

| Файл | Инструмент |
|---|---|
| `entrance_1280.jpg`, `entrance_m.jpg` | недоступно |
| `story_1280.jpg` / `.webm` / `.mp4`, `story_m.jpg` / `.webm` / `.mp4` | недоступно |
| `no_1280.jpg` / `.webm` / `.mp4`, `no_m.jpg` / `.webm` / `.mp4` | недоступно |
| `hint_1280.jpg` / `.webm` / `.mp4`, `hint_m.jpg` / `.webm` / `.mp4` | недоступно |
| `yes_1280.jpg` / `.webm` / `.mp4`, `yes_m.jpg` / `.webm` / `.mp4` | недоступно |
| `bill_1280.webm` / `.mp4`, `bill_m.webm` / `.mp4` | недоступно |
| `bill_end_1280.jpg`, `bill_end_m.jpg` | недоступно |

Файлы попали в репозиторий пакетами ассетов (`botobar_cursor_pack` / v4 / `botobar_idle_v2`); подробной цепочки генерации для сцен кроме ожидания с пустым бокалом в журнале нет.
