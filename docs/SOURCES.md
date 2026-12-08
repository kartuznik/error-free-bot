# SOURCES — факты сайта «Ботобар»

Каждое фактическое утверждение публичной части привязано к источнику. Утверждение без строки здесь — блокирующая ошибка.

| Утверждение | Где на сайте | Источник | URL / коммит |
|---|---|---|---|
| После «Стоп» «Продолжить» дублировала вопрос | Заказ 1, карточка случая | saldo-ai-chat-test README «ИИ-лог», последняя строка | https://github.com/kartuznik/saldo-ai-chat-test/blob/main/README.md#%D0%B8%D0%B8-%D0%BB%D0%BE%D0%B3 |
| 8 из 8 PASS | Причина №1, заказ 1 | Там же, таблица ночного чек-листа | https://github.com/kartuznik/saldo-ai-chat-test/blob/main/README.md#%D0%B8%D0%B8-%D0%BB%D0%BE%D0%B3 |
| Квен предложил несуществующую модель → 404 | Заказ 2 | README «ИИ-лог», 5-я строка | https://github.com/kartuznik/saldo-ai-chat-test/blob/main/README.md#%D0%B8%D0%B8-%D0%BB%D0%BE%D0%B3 |
| Замена liquid/lfm-2.5-2.6b:free → 200 | Заказ 2 | Там же | https://github.com/kartuznik/saldo-ai-chat-test/blob/main/README.md#%D0%B8%D0%B8-%D0%BB%D0%BE%D0%B3 |
| 404 → 200 | Причина №2 | Там же | https://github.com/kartuznik/saldo-ai-chat-test/blob/main/README.md#%D0%B8%D0%B8-%D0%BB%D0%BE%D0%B3 |
| окно свежести 2 дня / grounded generation | Заказ 3 | watchdog_bot README + коммиты | https://github.com/kartuznik/watchdog_bot/blob/main/README.md#grounded-generation ; https://github.com/kartuznik/watchdog_bot/commit/89f2fdf ; https://github.com/kartuznik/watchdog_bot/commit/c86e9eb |
| Реконструкция класса ошибки (заказ 3) | Экран и чек | Решение Ефима 20:58; плохой ответ не сохранён | недоступно как цитата ответа; защита в репозитории |
| Кнопка вела на ник Threads вместо @kartuznik | Заказ 4 | poket_game коммит | https://github.com/kartuznik/poket_game/commit/97242fd |
| 1 тест закрепляет 2 адреса | Причина №3 / заказ 4 | report.test.ts 160–179 | https://github.com/kartuznik/poket_game/blob/main/src/tools/audit-finish/report.test.ts |
| 52 замечания / 61 коммит fix(qa) | Только «Для техлида» заказа 4 | QA-проход poket_game 10–11.11.2026, фон | из журнала работ; на сайте с подписью фона |
| Бармен — скрипт | Пасхалка, чек, UI | Концепция v3 | docs/CONCEPT.md |
| Refero/Mobbin без подписки | AI Workflow | WORKLOG_DRAFT | docs/WORKLOG_DRAFT.md |
| Снимок poket_game для заимствований | AI_WORKLOG | SHA | 8ab786492526dd8a7679521fef289b012a31c1a3 |
| hygiene_scan.py | Workflow / защита | standards | https://github.com/kartuznik/standards/commit/7d66569 |

Публичные репозитории в «Как это сделано»:
- https://github.com/kartuznik/saldo-ai-chat-test
- https://github.com/kartuznik/watchdog_bot
- https://github.com/kartuznik/poket_game
- https://github.com/kartuznik/todolist_test
