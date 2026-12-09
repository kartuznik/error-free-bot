export interface ReceiptCaughtIngredient {
  readonly orderId: 1 | 2 | 3 | 4;
  readonly cause: string;
  readonly firstTry: boolean;
  readonly withHint: boolean;
}

export interface ReceiptData {
  readonly checkNo: string;
  readonly createdAtMs: number;
  readonly caught: readonly ReceiptCaughtIngredient[];
  readonly firstTryCount: number;
  readonly repoUrl: string;
}

export const SITE_URL = 'https://kartuznik.github.io/error-free-bot/';
export const REPO_URL = 'https://github.com/kartuznik/error-free-bot';
export const TELEGRAM = '@kartuznik';

/** Shown only in order-3 explanation after a correct answer — not above the story. */
export const RECONSTRUCTION_NOTE =
  'Реконструкция класса ошибки. Настоящий плохой ответ не сохранился; в проекте видно, какая защита теперь это предотвращает';

/** Short receipt cause lines — verbatim. */
export const RECEIPT_CAUSES = [
  '«Продолжить» = повтор вопроса',
  'Несуществующая модель',
  'Старое выдано за сегодня (реконструкция)',
  'Перепутан никнейм',
] as const;

export const REASONS = [
  'Проектирую сценарий пользователя, а не только пишу запрос AI — 8 из 8 PASS',
  'Организую AI-разработку: контекст, роли, проверка — 404 → 200',
  'Отвечаю за качество: поведение, ошибки, надёжность — окно свежести 2 дня; 1 тест закрепляет 2 адреса',
] as const;
