export interface ReceiptCaughtIngredient {
  readonly orderId: 1 | 2 | 3 | 4;
  readonly orderTitle: string;
  readonly answerLabel: string;
  readonly firstTry: boolean;
  /** Full correct-explanation text — never truncated mid-word. */
  readonly caseText: string;
  readonly sourceLabel: string;
  readonly sourceUrl: string;
  readonly reconstructionNote?: string;
}

export interface ReceiptData {
  readonly checkNo: string;
  readonly createdAtMs: number;
  readonly orderTitlesInVisitorOrder: readonly string[];
  readonly caught: readonly ReceiptCaughtIngredient[];
  readonly firstTryCount: number;
  readonly reasons: readonly string[];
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
