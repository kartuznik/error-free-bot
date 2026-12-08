export interface ReceiptCaughtIngredient {
  readonly orderId: 1 | 2 | 3 | 4;
  readonly orderTitle: string;
  readonly ingredientName: string;
  readonly attempt: number;
  readonly withHint: boolean;
  readonly caseShort: string;
  readonly sourceLabel: string;
  readonly reconstructionNote?: string;
}

export interface ReceiptData {
  readonly checkNo: string;
  readonly createdAtMs: number;
  readonly orderTitlesInVisitorOrder: readonly string[];
  readonly caught: readonly ReceiptCaughtIngredient[];
  readonly caughtWithoutHint: number;
  readonly extraAttempts: number;
  readonly reasons: readonly string[];
  readonly checklist: readonly string[];
  readonly siteUrl: string;
  readonly repoUrl: string;
  readonly telegram: string;
}

export const SITE_URL = 'https://kartuznik.github.io/error-free-bot/';
export const REPO_URL = 'https://github.com/kartuznik/error-free-bot';
export const TELEGRAM = '@kartuznik';

export const RECONSTRUCTION_NOTE =
  'Реконструкция класса ошибки. Настоящий плохой ответ не сохранился; в проекте видно, какая защита теперь это предотвращает';

export const REASONS = [
  'Проектирую сценарий пользователя, а не только пишу запрос AI — 8 из 8 PASS',
  'Организую AI-разработку: контекст, роли, проверка — 404 → 200',
  'Отвечаю за качество: поведение, ошибки, надёжность — окно свежести 2 дня; 1 тест закрепляет 2 адреса',
] as const;

/** Sample data for stage-1 PNG trial. */
export function trialReceiptData(now = Date.now()): ReceiptData {
  return {
    checkNo: '0001',
    createdAtMs: now,
    orderTitlesInVisitorOrder: [
      'Чат со стоп/продолжить',
      'Бот на бесплатной модели',
      'Бот «что нового сегодня»',
      'Кнопка «Написать автору»',
    ],
    caught: [
      {
        orderId: 1,
        orderTitle: 'Чат со стоп/продолжить',
        ingredientName: 'Кнопка «Продолжить»',
        attempt: 1,
        withHint: false,
        caseShort: 'После «Стоп» дублировала вопрос',
        sourceLabel: 'saldo-ai-chat-test README',
      },
      {
        orderId: 2,
        orderTitle: 'Бот на бесплатной модели',
        ingredientName: 'Название модели',
        attempt: 2,
        withHint: true,
        caseShort: 'Несуществующая модель → 404',
        sourceLabel: 'saldo-ai-chat-test README',
      },
      {
        orderId: 3,
        orderTitle: 'Бот «что нового сегодня»',
        ingredientName: 'Источник без проверки свежести',
        attempt: 1,
        withHint: false,
        caseShort: 'Старые данные как «сегодня»',
        sourceLabel: 'watchdog_bot README',
        reconstructionNote: RECONSTRUCTION_NOTE,
      },
      {
        orderId: 4,
        orderTitle: 'Кнопка «Написать автору»',
        ingredientName: 'Ссылка в Telegram',
        attempt: 1,
        withHint: false,
        caseShort: 'Ник из Threads вместо @kartuznik',
        sourceLabel: 'poket_game 97242fd',
      },
    ],
    caughtWithoutHint: 3,
    extraAttempts: 1,
    reasons: [...REASONS],
    checklist: [
      'Пройду сценарий руками, а не только прочитаю список функций',
      'Проверю название модели живым запросом до плана',
    ],
    siteUrl: SITE_URL,
    repoUrl: REPO_URL,
    telegram: TELEGRAM,
  };
}
