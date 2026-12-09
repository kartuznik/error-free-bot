export type OrderId = 1 | 2 | 3 | 4;
export type StageState = 'story' | 'no' | 'hint' | 'yes' | 'final' | 'bill';

export interface AnswerOption {
  readonly id: string;
  readonly label: string;
  readonly correct: boolean;
  /** Reply on wrong pick; empty for the correct option. */
  readonly wrongReply: string;
}

export interface OrderScenario {
  readonly id: OrderId;
  readonly title: string;
  readonly story: string;
  readonly options: readonly AnswerOption[];
  readonly hint: string;
  readonly correctExplanation: string;
  readonly sourceId: string;
  /** Words from the correct answer that must not appear in the story. */
  readonly stopWords: readonly string[];
  readonly reconstruction: boolean;
}

export interface ScenarioBundle {
  readonly entranceLine: string;
  readonly orders: readonly OrderScenario[];
  readonly finalLine: string;
  readonly billButton: string;
}

/** Length limits from the head of SCENARIO_v3.md (pinned by tests/v7-guards.test.ts). */
export const LIMITS = {
  story: 140,
  option: 26,
  wrongReply: 70,
  hint: 80,
  correct: 120,
  finalLine: 100,
} as const;

/** Texts from SCENARIO_v3.md — source of truth, do not rewrite. */
export const SCENARIO: ScenarioBundle = {
  billButton: 'Подать счёт',
  entranceLine: 'Четыре запутанные истории. Найдёшь, в чём подвох?',
  finalLine:
    'Все 4 заказа готовы. Это мои настоящие промахи, и каждый теперь ловит тест. Готовлю чек.',
  orders: [
    {
      id: 1,
      title: 'Чат, где ответ можно остановить',
      story:
        'Мой чат-бот писал гостю длинный ответ. Гость нажал «Стоп», потом «Продолжить», а бот повторил его вопрос и начал с нуля. Почему?',
      options: [
        {
          id: 'o1-a',
          label: 'Модель сбилась с мысли',
          correct: false,
          wrongReply: 'Модель ответила на то, что ей прислали. А что прислали?',
        },
        {
          id: 'o1-b',
          label: 'Кнопка повторяла запрос',
          correct: true,
          wrongReply: '',
        },
        {
          id: 'o1-c',
          label: 'Гость кликнул дважды',
          correct: false,
          wrongReply: 'Я проверял: одно нажатие, а дубль всё равно есть.',
        },
        {
          id: 'o1-d',
          label: 'История задвоилась сама',
          correct: false,
          wrongReply: 'История пишет то, что пришло. Пришло два вопроса.',
        },
      ],
      hint: 'Модель и история честные. Что на самом деле уходит в модель по «Продолжить»?',
      correctExplanation:
        'Да. Под «Продолжить» сидел обычный повтор запроса. Теперь бот дописывает оборванный ответ, проверка 8 из 8.',
      sourceId: 'saldo-continue',
      stopWords: ['повторяла', 'повтор запроса'],
      reconstruction: false,
    },
    {
      id: 2,
      title: 'Бот на бесплатной модели',
      story:
        'Собрал бота на бесплатной модели. Ключ рабочий, а бот молчит, в логах 404 «не найдено». Что не так?',
      options: [
        {
          id: 'o2-a',
          label: 'Кончился бесплатный лимит',
          correct: false,
          wrongReply: 'Лимиты помечаются другой ошибкой. Тут именно «не найдено».',
        },
        {
          id: 'o2-b',
          label: 'Неверный ключ к сервису',
          correct: false,
          wrongReply: 'Ключ проверил. С неверным ошибка была бы другой.',
        },
        {
          id: 'o2-c',
          label: 'Такой модели не существует',
          correct: true,
          wrongReply: '',
        },
        {
          id: 'o2-d',
          label: 'Сервис сейчас не отвечает',
          correct: false,
          wrongReply: 'Сервис живой: соседние запросы проходят.',
        },
      ],
      hint: 'Ключ, сервис и лимит в порядке. Всё ли, что я вписал в запрос, существует?',
      correctExplanation:
        'Точно. Квен подсказал название модели, которой уже не было. Заменил и проверил живым запросом: был 404, стал 200.',
      sourceId: 'saldo-model-404',
      stopWords: ['не существует', 'названия не'],
      reconstruction: false,
    },
    {
      id: 3,
      title: 'Бот «что нового сегодня»',
      story:
        'Гость спросил: «Что нового сегодня?» Бот уверенно дал три новости со ссылками. А гость видел их ещё летом. Что не так?',
      options: [
        {
          id: 'o3-a',
          label: 'Бот выдумал новости',
          correct: false,
          wrongReply: 'Ссылки настоящие, и новости тоже были.',
        },
        {
          id: 'o3-b',
          label: 'Поиск ничего не вернул',
          correct: false,
          wrongReply: 'Если бы не нашёл, так бы и сказал. А тут насыпал.',
        },
        {
          id: 'o3-c',
          label: 'Старое выдано за новое',
          correct: true,
          wrongReply: '',
        },
        {
          id: 'o3-d',
          label: 'Гость не так спросил',
          correct: false,
          wrongReply: 'Неверных вопросов не бывает. Бывают неверные ответы.',
        },
      ],
      hint: 'Новости настоящие, ссылки рабочие. А когда всё это было?',
      correctExplanation:
        'Да. Это реконструкция, но защита настоящая: даты только из выдачи поиска и окно свежести в 2 дня.',
      sourceId: 'watchdog-freshness',
      stopWords: ['старое выдано', 'выдано за новое'],
      reconstruction: true,
    },
    {
      id: 4,
      title: 'Кнопка «Написать автору»',
      story:
        'Гость прошёл мою игру и жмёт «Написать автору». Телеграм открылся, а написать мне он не может. Почему?',
      options: [
        {
          id: 'o4-a',
          label: 'Нет Телеграма у гостя',
          correct: false,
          wrongReply: 'Телеграм же открылся. Копай глубже.',
        },
        {
          id: 'o4-b',
          label: 'Я перепутал свои ники',
          correct: true,
          wrongReply: '',
        },
        {
          id: 'o4-c',
          label: 'Телеграм сменил ссылки',
          correct: false,
          wrongReply: 'Телеграм ничего не менял. Менять надо что-то другое.',
        },
        {
          id: 'o4-d',
          label: 'Профиль скрыт настройками',
          correct: false,
          wrongReply: 'Тогда открылся бы мой профиль, просто закрытый.',
        },
      ],
      hint: 'Телеграм работает, ссылка живая. А куда именно она ведёт?',
      correctExplanation:
        'Да, кнопка вела на мой ник в Threads вместо TG. Исправил и закрепил тестом.',
      sourceId: 'poket-telegram',
      stopWords: ['перепутал', 'ники'],
      reconstruction: false,
    },
  ],
};

export function getOrder(id: OrderId): OrderScenario {
  const order = SCENARIO.orders.find((o) => o.id === id);
  if (!order) throw new Error(`Unknown order ${id}`);
  return order;
}

export function correctOption(order: OrderScenario): AnswerOption {
  const opt = order.options.find((o) => o.correct);
  if (!opt) throw new Error(`Order ${order.id} has no correct option`);
  return opt;
}
