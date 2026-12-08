export type OrderId = 1 | 2 | 3 | 4;

export interface Ingredient {
  readonly id: string;
  readonly name: string;
  readonly blurb: string;
  /** True only for the spoiled ingredient of this order. */
  readonly spoiled: boolean;
  /**
   * Visible “с душком” cue that also appears in the guest order and/or recipe
   * card text so the catch is deducible before the first tap.
   */
  readonly spoilSign?: string;
  readonly freshWhy: string;
  readonly freshReplacement: string;
}

export interface CaseCard {
  readonly broke: string;
  readonly guestWouldSee: string;
  readonly whoCaught: string;
  readonly rule: string;
  readonly sourceLabel: string;
  readonly sourceUrl: string;
  readonly checklistItem: string;
  readonly reconstructionNote?: string;
  readonly techLeadHtml: string;
  readonly rolesNote?: string;
}

export interface OrderDef {
  readonly id: OrderId;
  readonly title: string;
  readonly guestOrder: string;
  readonly menuBlurb: string;
  readonly reasonId: 1 | 2 | 3;
  readonly ingredients: readonly Ingredient[];
  readonly bartenderHint: string;
  readonly caseCard: CaseCard;
  readonly figure: string;
}

export const SPOIL_SIGN = 'с душком';

export const REASON_CARDS = [
  {
    id: 1 as const,
    title: 'Проектирую сценарий пользователя, а не только пишу запрос AI',
    figure: '8 из 8 PASS',
  },
  {
    id: 2 as const,
    title: 'Организую AI-разработку: контекст, роли, проверка',
    figure: '404 → 200',
  },
  {
    id: 3 as const,
    title: 'Отвечаю за качество: поведение, ошибки, надёжность',
    figures: ['окно свежести 2 дня', '1 тест закрепляет 2 адреса'] as const,
  },
] as const;

export const ORDERS: readonly OrderDef[] = [
  {
    id: 1,
    title: 'Чат, где ответ можно остановить и продолжить',
    menuBlurb: 'Стоп не должен ломать продолжение.',
    guestOrder:
      'Нужен чат: гость жмёт «Стоп», потом «Продолжить». В миксе кнопка «Продолжить» с душком — после стопа она снова шлёт тот же вопрос, а не дописывает ответ.',
    reasonId: 1,
    figure: '8 из 8 PASS',
    bartenderHint:
      'Пройди сценарий гостя: остановил → продолжил. Что ломает продолжение ответа?',
    ingredients: [
      {
        id: 'o1-stop',
        name: 'Обработчик «Стоп»',
        blurb: 'Обрывает стрим и помечает сообщение незавершённым.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: стоп сам по себе отрабатывает корректно',
        freshReplacement: 'Обработчик «Стоп»',
      },
      {
        id: 'o1-continue',
        name: 'Кнопка «Продолжить»',
        blurb: 'Должна дописать оборванный ответ. Сейчас с душком: шлёт вопрос заново.',
        spoiled: true,
        spoilSign: SPOIL_SIGN,
        freshWhy: '',
        freshReplacement:
          'Кнопка «Продолжить» (сервисный промпт + дописка в оборванное сообщение)',
      },
      {
        id: 'o1-history',
        name: 'История сообщений',
        blurb: 'Хранит пары вопрос–ответ для контекста.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: история только отражает то, что прислал UI',
        freshReplacement: 'История сообщений',
      },
      {
        id: 'o1-stream',
        name: 'Стрим ответа',
        blurb: 'Поток токенов от модели в пузырь ответа.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: стрим не отвечает за метку continue/retry',
        freshReplacement: 'Стрим ответа',
      },
      {
        id: 'o1-prompt',
        name: 'Системный промпт чата',
        blurb: 'Общие правила тона и формата.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: промпт не выбирает retry вместо continue',
        freshReplacement: 'Системный промпт чата',
      },
    ],
    caseCard: {
      broke:
        'После «Стоп» кнопка «Продолжить» дублировала вопрос пользователя вместо продолжения ответа (retry под меткой continue).',
      guestWouldSee: 'Гость остановил ответ, нажал «Продолжить» — и увидел свой вопрос ещё раз.',
      whoCaught:
        'Ефим заметил по дублям пар в истории при ручном проходе сценария.',
      rule:
        'Продолжение — сервисным промптом с дописыванием в оборванное сообщение; живая проба модели подтвердила.',
      sourceLabel: 'saldo-ai-chat-test · README · ИИ-лог',
      sourceUrl:
        'https://github.com/kartuznik/saldo-ai-chat-test/blob/main/README.md#%D0%B8%D0%B8-%D0%BB%D0%BE%D0%B3',
      checklistItem:
        'Пройду сценарий руками, а не только прочитаю список функций',
      techLeadHtml:
        '<p>Источник: README saldo-ai-chat-test, раздел «ИИ-лог», последняя строка. Цифра приёмки: 8 из 8 PASS в таблице ночного чек-листа.</p>',
    },
  },
  {
    id: 2,
    title: 'Бот на бесплатной модели',
    menuBlurb: 'Имя модели проверяют живым запросом.',
    guestOrder:
      'Собери бота на бесплатной модели. В рецепте название модели с душком: взято «как в документации», без живого запроса — апстрим отвечает 404.',
    reasonId: 2,
    figure: '404 → 200',
    bartenderHint:
      'Что нельзя фиксировать в плане, пока не ответил живой запрос?',
    ingredients: [
      {
        id: 'o2-router',
        name: 'Маршрутизация запросов',
        blurb: 'Куда слать prompt на инференс.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: роутер не выбирает id модели из примера docs',
        freshReplacement: 'Маршрутизация запросов',
      },
      {
        id: 'o2-model',
        name: 'Название модели',
        blurb: 'meta-llama/…:free из примера. С душком: модели нет, будет 404.',
        spoiled: true,
        spoilSign: SPOIL_SIGN,
        freshWhy: '',
        freshReplacement: 'liquid/lfm-2.5-2.6b:free (проверено живым запросом)',
      },
      {
        id: 'o2-prompt',
        name: 'Промпт ассистента',
        blurb: 'Текст задачи для модели.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: промпт не отвечает за id модели',
        freshReplacement: 'Промпт ассистента',
      },
      {
        id: 'o2-limits',
        name: 'Лимиты бесплатного тарифа',
        blurb: 'Ожидаемые ограничения скорости.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: лимиты не дают 404 на несуществующую модель',
        freshReplacement: 'Лимиты бесплатного тарифа',
      },
      {
        id: 'o2-fallback',
        name: 'Запасной ответ при ошибке',
        blurb: 'Сообщение гостю, если инференс упал.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: запасной текст не выбирает модель',
        freshReplacement: 'Запасной ответ при ошибке',
      },
    ],
    caseCard: {
      broke:
        'AI уверенно предложил несуществующую модель — правило "проверить живым запросом" поймало это до кода',
      guestWouldSee: 'Бот не поднимается: апстрим отвечает 404 на id модели.',
      whoCaught:
        'Квен предложил id по docs; процесс потребовал живой запрос до фиксации в плане — запрос показал 404.',
      rule:
        'Название модели проверять живым запросом до фиксации в плане. Замена: liquid/lfm-2.5-2.6b:free → 200.',
      sourceLabel: 'saldo-ai-chat-test · README · ИИ-лог',
      sourceUrl:
        'https://github.com/kartuznik/saldo-ai-chat-test/blob/main/README.md#%D0%B8%D0%B8-%D0%BB%D0%BE%D0%B3',
      checklistItem:
        'Проверю название модели живым запросом до того, как внесу в план',
      rolesNote:
        'Роли: координация — Ефим; код — ассистент/Cursor; независимая проверка — отдельный проход (Котелок).',
      techLeadHtml:
        '<p>Квен предложил <code>meta-llama/llama-3.2-3b-instruct:free</code>. Живой запрос → 404. Замена <code>liquid/lfm-2.5-2.6b:free</code> → 200. Источник: README, «ИИ-лог», 5-я строка.</p>',
    },
  },
  {
    id: 3,
    title: 'Бот, который отвечает на «что нового сегодня»',
    menuBlurb: 'Свежесть данных не угадывают.',
    guestOrder:
      'Бот отвечает на «что нового сегодня». В миксе источник данных с душком: без окна свежести можно выдать старое за сегодняшнее.',
    reasonId: 3,
    figure: 'окно свежести 2 дня',
    bartenderHint:
      'Что должно отбраковать «июль» в ответе на «сегодня»?',
    ingredients: [
      {
        id: 'o3-search',
        name: 'Поиск по источникам',
        blurb: 'Выдача фактов и дат только из поиска.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: поиск есть; ломается отсутствие проверки свежести',
        freshReplacement: 'Поиск по источникам',
      },
      {
        id: 'o3-ground',
        name: 'Привязка ответа к источникам',
        blurb: 'Черновик режется, если даты вне выдачи.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: grounded generation — защита, не порча',
        freshReplacement: 'Привязка ответа к источникам',
      },
      {
        id: 'o3-fresh',
        name: 'Источник данных без проверки свежести',
        blurb: 'С душком: нет окна свежести для «сегодня/сейчас».',
        spoiled: true,
        spoilSign: SPOIL_SIGN,
        freshWhy: '',
        freshReplacement: 'Источник с окном свежести 2 дня и пометкой даты данных',
      },
      {
        id: 'o3-tone',
        name: 'Тон ответа',
        blurb: 'Спокойный, без кликбейта.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: тон не подменяет дату данных',
        freshReplacement: 'Тон ответа',
      },
      {
        id: 'o3-cache',
        name: 'Кэш выдачи',
        blurb: 'Ускоряет повторные вопросы.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: кэш подчиняется правилам свежести, если они есть',
        freshReplacement: 'Кэш выдачи',
      },
    ],
    caseCard: {
      broke:
        'Класс ошибки: бот может подать устаревшие данные как «сегодня», если нет окна свежести.',
      guestWouldSee: 'На вопрос «что нового сегодня» — факты не из сегодняшнего окна.',
      whoCaught:
        'В проекте видны защита и приёмка честности; настоящий плохой ответ не сохранился.',
      rule:
        'Окно свежести по умолчанию 2 дня; для «сегодня/сейчас» — явная пометка даты данных.',
      sourceLabel: 'watchdog_bot · Grounded generation / Freshness',
      sourceUrl:
        'https://github.com/kartuznik/watchdog_bot/blob/main/README.md#grounded-generation',
      checklistItem: 'Сверю даты в ответе с источниками',
      reconstructionNote:
        'Реконструкция класса ошибки. Настоящий плохой ответ не сохранился; в проекте видно, какая защита теперь это предотвращает',
      techLeadHtml:
        '<p>Коммиты <a href="https://github.com/kartuznik/watchdog_bot/commit/89f2fdf">89f2fdf</a>, <a href="https://github.com/kartuznik/watchdog_bot/commit/c86e9eb">c86e9eb</a>. README: Grounded generation, Freshness retrieval. Окно свежести по умолчанию 2 дня.</p>',
    },
  },
  {
    id: 4,
    title: 'Кнопка «Написать автору»',
    menuBlurb: 'Адрес в Telegram легко перепутать.',
    guestOrder:
      'Кнопка «Написать автору» в Telegram. В миксе ссылка с душком: ведёт на ник из Threads, а не на @kartuznik.',
    reasonId: 3,
    figure: '1 тест закрепляет 2 адреса',
    bartenderHint: 'Какой ингредиент открывает не тот профиль?',
    ingredients: [
      {
        id: 'o4-label',
        name: 'Подпись кнопки',
        blurb: 'Текст «Написать автору».',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: подпись верная, ломается href',
        freshReplacement: 'Подпись кнопки',
      },
      {
        id: 'o4-link',
        name: 'Ссылка в Telegram',
        blurb: 'С душком: ник из Threads вместо @kartuznik.',
        spoiled: true,
        spoilSign: SPOIL_SIGN,
        freshWhy: '',
        freshReplacement: 'Ссылка t.me/kartuznik',
      },
      {
        id: 'o4-copy',
        name: 'Копирование текста',
        blurb: 'Буфер перед открытием чата.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: копирование не подменяет href',
        freshReplacement: 'Копирование текста',
      },
      {
        id: 'o4-share',
        name: 'Web Share (если есть)',
        blurb: 'Поделиться файлом с телефона.',
        spoiled: false,
        freshWhy: 'этот свежий, вот почему: share не задаёт Telegram-ник автора',
        freshReplacement: 'Web Share (если есть)',
      },
    ],
    caseCard: {
      broke:
        'Кнопка открывала Telegram по нику из Threads вместо @kartuznik.',
      guestWouldSee: '«Написать автору» уводила не к Ефиму.',
      whoCaught: 'Исправлено в коммите; добавлен тест на оба адреса.',
      rule: '1 тест закрепляет 2 адреса и запрещает их перепутать.',
      sourceLabel: 'poket_game · 97242fd · report.test.ts',
      sourceUrl: 'https://github.com/kartuznik/poket_game/commit/97242fd',
      checklistItem: 'Закреплю тестом ссылки, которые легко перепутать',
      techLeadHtml:
        '<p>Коммит <a href="https://github.com/kartuznik/poket_game/commit/97242fd">97242fd</a>; тест <code>src/tools/audit-finish/report.test.ts</code>, строки 160–179.</p><div data-tech-lead-qa="poket-background"><p>общий QA-проход poket_game 10–11.11.2026, фон: 52 замечания → 61 коммит fix(qa).</p></div>',
    },
  },
];

export function getOrder(id: OrderId): OrderDef {
  const order = ORDERS.find((o) => o.id === id);
  if (!order) throw new Error(`Unknown order ${id}`);
  return order;
}

export function spoiledIngredient(order: OrderDef): Ingredient {
  const item = order.ingredients.find((i) => i.spoiled);
  if (!item) throw new Error(`Order ${order.id} has no spoiled ingredient`);
  return item;
}
