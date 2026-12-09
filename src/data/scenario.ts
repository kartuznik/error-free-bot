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
  readonly orders: readonly OrderScenario[];
  readonly finalLine: string;
  readonly billButton: string;
}

/** Texts from _incoming/SCENARIO.md — source of truth, do not rewrite. */
export const SCENARIO: ScenarioBundle = {
  billButton: 'Подать счёт',
  finalLine:
    'Ну вот мы и закончили с заказами: все 4 теперь готовы к подаче. Это мои настоящие промахи и промахи моих помощников, и каждый теперь ловится правилом или тестом. Готовлю чек.',
  orders: [
    {
      id: 1,
      title: 'Чат, где ответ можно остановить',
      story:
        'Гость попросил моего чат-бота написать длинный ответ. На середине нажал «Стоп», подумал и нажал «Продолжить». И тут в чате второй раз появился его же вопрос, а бот начал отвечать заново, с первой строки. Гость смотрит на экран: я же просил продолжить. Как думаешь, от чего бота так переклинило?',
      options: [
        {
          id: 'o1-a',
          label: 'Модель потеряла нить разговора',
          correct: false,
          wrongReply:
            'Модель честно ответила на то, что ей прислали. Интереснее, что именно ей прислали.',
        },
        {
          id: 'o1-b',
          label: '«Продолжить» отправляла вопрос заново',
          correct: true,
          wrongReply: '',
        },
        {
          id: 'o1-c',
          label: 'Гость нажал кнопку дважды подряд',
          correct: false,
          wrongReply:
            'Я тоже сначала так подумал, но проверил руками: одно нажатие, а дубль всё равно есть.',
        },
        {
          id: 'o1-d',
          label: 'История задвоилась при сохранении',
          correct: false,
          wrongReply:
            'История записывает ровно то, что пришло. Пришло два вопроса, значит, их кто-то отправил.',
        },
      ],
      hint: 'Модель отвечает исправно, история пишет честно, гость жмёт один раз. Не хватает одной проверки: что на самом деле уходит в модель, когда жмёшь «Продолжить»?',
      correctExplanation:
        'Да, вот он, ингредиент с душком. Под надписью «Продолжить» сидел обычный повтор запроса. Я поймал это вручную, когда увидел задвоенные пары в истории. Теперь продолжение дописывает оборванное сообщение, живая проба это подтвердила, ночной чек-лист прошёл 8 из 8.',
      sourceId: 'saldo-continue',
      stopWords: ['отправляла', 'повтор запроса'],
      reconstruction: false,
    },
    {
      id: 2,
      title: 'Бот на бесплатной модели',
      story:
        'Собрал бота на бесплатной модели: план готов, код готов. Запускаю, а бот на любое сообщение молчит, и в логах ответ сервера 404, «не найдено». Ключ рабочий, интернет есть. Что не так?',
      options: [
        {
          id: 'o2-a',
          label: 'Закончился бесплатный лимит запросов',
          correct: false,
          wrongReply:
            'Хорошая мысль, но про лимит сервер сообщает своей ошибкой. А тут именно «не найдено».',
        },
        {
          id: 'o2-b',
          label: 'Неверный ключ доступа к сервису',
          correct: false,
          wrongReply:
            'Я бы тоже на него подумал. Но ключ я проверил, и с неверным ключом ошибка была бы другой.',
        },
        {
          id: 'o2-c',
          label: 'Модели с таким названием не существует',
          correct: true,
          wrongReply: '',
        },
        {
          id: 'o2-d',
          label: 'Сервис временно не работает',
          correct: false,
          wrongReply:
            'Тоже бывает, но сервис живой: соседние запросы проходят. Не находится что-то одно.',
        },
      ],
      hint: 'Ключ рабочий, сервис живой, лимит на месте. Не хватает одной проверки: всё ли, что я вписал в запрос, существует на самом деле?',
      correctExplanation:
        'Точно. Квен подсказал название модели по примеру из документации OpenRouter, а такой модели там уже не было. Я заменил её на рабочую и проверил живым запросом: был 404, стал 200. С тех пор правило: название модели проверяю живым запросом до того, как вписать его в план.',
      sourceId: 'saldo-model-404',
      stopWords: ['не существует', 'названия не'],
      reconstruction: false,
    },
    {
      id: 3,
      title: 'Бот «что нового сегодня»',
      story:
        'Гость спросил бота: «Что нового сегодня?» Бот бодро выдал три новости, уверенно и со ссылками. Гость читает и говорит: «Так я это видел ещё летом». Что подали не так?',
      options: [
        {
          id: 'o3-a',
          label: 'Бот выдумал новости сам',
          correct: false,
          wrongReply:
            'Фантазий и выдумок тут нет: ссылки настоящие, и новости тоже были.',
        },
        {
          id: 'o3-b',
          label: 'Поиск сломался и ничего не вернул',
          correct: false,
          wrongReply:
            'Бот честный: если бы ничего не нашёл, честно пришёл бы с повинной. А тут насыпал, и много.',
        },
        {
          id: 'o3-c',
          label: 'Бот выдал старое за сегодняшнее',
          correct: true,
          wrongReply: '',
        },
        {
          id: 'o3-d',
          label: 'Гость неправильно задал вопрос',
          correct: false,
          wrongReply:
            'Неверным может быть только тот вопрос, который не задали. Клиент хочет ответ, и он должен быть верным.',
        },
      ],
      hint: 'Новости настоящие, ссылки рабочие. Не хватает одной проверки: когда всё это было?',
      correctExplanation:
        'Да. Сразу скажу честно: это реконструкция, настоящий плохой ответ не сохранился. Зато в проекте видно защиту. Факты и даты бот берёт только из выдачи поиска, проверка режет черновики с датами не из источников, а для «сегодня» есть окно свежести (по умолчанию 2 дня) и пометка, на какую дату данные.',
      sourceId: 'watchdog-freshness',
      stopWords: ['старое за сегодняшнее', 'выдал старое'],
      reconstruction: true,
    },
    {
      id: 4,
      title: 'Кнопка «Написать автору»',
      story:
        'Гость прошёл мою игру до конца, ему понравилось, и он жмёт «Написать автору». Телеграм открывается, а написать мне гость так и не может. Что не так?',
      options: [
        {
          id: 'o4-a',
          label: 'У гостя не установлен Телеграм',
          correct: false,
          wrongReply: 'Телеграм же открылся, копай глубже.',
        },
        {
          id: 'o4-b',
          label: 'Я перепутал свои никнеймы',
          correct: true,
          wrongReply: '',
        },
        {
          id: 'o4-c',
          label: 'Телеграм поменял формат ссылок',
          correct: false,
          wrongReply:
            'Телеграм ничего не менял. Но менять что-то точно нужно, только где?',
        },
        {
          id: 'o4-d',
          label: 'Мой профиль скрыт настройками',
          correct: false,
          wrongReply:
            'Тогда открылся бы мой профиль, просто закрытый. Ещё варианты?',
        },
      ],
      hint: 'Телеграм работает, кнопка жмётся, ссылка живая. Не хватает одной проверки: куда именно она ведёт?',
      correctExplanation:
        'Да. Кнопка вела на мой ник из Threads вместо @kartuznik. Я исправил ссылку и добавил тест, который закрепляет оба адреса и не даёт их перепутать. Нашлось это при проверке игры, где набралось 52 замечания.',
      sourceId: 'poket-telegram',
      stopWords: ['никнеймы', 'перепутал'],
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
