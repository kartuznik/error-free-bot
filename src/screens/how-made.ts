/** Static «Как это сделано» — H2/H3 verbatim for guard tests. */
export function renderHowMade(): string {
  return `
  <article class="how" id="how-made">
    <header class="topbar">
      <a href="#/">← Ботобар</a>
      <span>Как это сделано</span>
      <div class="how-theme" role="group" aria-label="Тема страницы">
        <button type="button" data-theme-pick="light" aria-pressed="false">Светлая</button>
        <button type="button" data-theme-pick="dark" aria-pressed="false">Тёмная</button>
        <button type="button" data-theme-pick="system" aria-pressed="true">Системная</button>
      </div>
    </header>

    <h1>Как это сделано</h1>
    <p class="lede">Сайт собрал Ефим с AI-ассистентами. Бармен на экране — скрипт, не живой чат.</p>

    <h2>AI Workflow</h2>

    <h3>Инструменты и модели</h3>
    <p>Котелок (Grok Bot) — концепция и сверка. Квен — ревью и промпт. Cursor — код. Конкретные версии моделей в логах: где неизвестны — недоступно.</p>
    <details class="tech">
      <summary>Для техлида</summary>
      <p>Токены инструментов: недоступно. Живой AI в продукте не используется.</p>
    </details>

    <h3>Плагины, коннекторы, MCP и скиллы</h3>
    <p>Refero и Mobbin пробовали на этапе макетов — без подписки, не использовались. Остальное — штатный Cursor и shell.</p>
    <details class="tech">
      <summary>Для техлида</summary>
      <p>Факт из docs/WORKLOG_DRAFT.md (08.12.2026).</p>
    </details>

    <h3>Какие задачи передавались AI</h3>
    <p>Концепция, макеты, промпт исполнителю, барная сцена, тексты сценария, тесты-сторожа, PNG-чек.</p>

    <h3>Как формировался контекст и ставились задачи</h3>
    <p>Роли разделены: Ефим решает, Котелок концепция, Квен промпт, Cursor код, Котелок независимая проверка. Контекст — CONCEPT, SOURCES, SCENARIO, промпты в docs/prompts.</p>

    <h3>Ключевые промпты</h3>
    <p>См. <a href="https://github.com/kartuznik/error-free-bot/blob/main/docs/prompts/01-cursor-main.md">docs/prompts/01-cursor-main.md</a> и пакет v3.</p>

    <h3>Как проверялся и дорабатывался результат</h3>
    <p>typecheck, vitest (логика + guard), сборка, size-check, пробный PNG. Независимую проверку UI делает Котелок.</p>

    <h3>Где AI ошибался</h3>
    <p>На концепции всплывали цифры без источника в репозиториях — отсеяны сверкой. Пример «ключ в клиенте» на макете не был реальным случаем.</p>
    <details class="tech">
      <summary>Для техлида</summary>
      <p>Подробности — раздел «Ошибки AI и исправления» в AI_WORKLOG.md.</p>
    </details>

    <h3>Что изменено вручную</h3>
    <p>Решения и апрувы Ефима по концепции, SCENARIO и промпту v3. Остальное — по журналу коммитов.</p>

    <h3>Время по этапам</h3>
    <p>См. AI_WORKLOG.md. Неизмеримое — «недоступно».</p>

    <h3>Токены</h3>
    <p>недоступно</p>

    <h2>Стек</h2>

    <h3>Frontend и backend</h3>
    <p>Только frontend. Backend нет — осознанное решение: статичный сайт, нет ключей.</p>

    <h3>Фреймворки и библиотеки</h3>
    <p>Vite, TypeScript, Vitest, modern-screenshot. Без UI-фреймворка.</p>

    <h3>AI-модели и среды разработки</h3>
    <p>Cursor; Котелок; Квен. Версии моделей: недоступно, где инструмент не показал.</p>

    <h3>MCP, плагины, коннекторы и скиллы</h3>
    <p>Refero/Mobbin — попытка без подписки. Иных MCP в сборке сайта нет.</p>

    <h3>Хостинг, база данных и сервисы</h3>
    <p>GitHub Pages. Базы нет; прогресс смены в памяти вкладки, после обновления — снова вход.</p>

    <h3>Почему такой стек</h3>
    <p>Нужен нулевой backend и предсказуемый деплой. Статика, тесты в CI до публикации, чек рисуется в браузере. Платных сервисов нет.</p>

    <h2>Репозитории</h2>
    <ul>
      <li><a href="https://github.com/kartuznik/saldo-ai-chat-test">saldo-ai-chat-test</a></li>
      <li><a href="https://github.com/kartuznik/watchdog_bot">watchdog_bot</a></li>
      <li><a href="https://github.com/kartuznik/poket_game">poket_game</a></li>
      <li><a href="https://github.com/kartuznik/todolist_test">todolist_test</a></li>
    </ul>
  </article>`;
}

export const HOW_MADE_H2 = ['AI Workflow', 'Стек'] as const;

export const HOW_MADE_WORKFLOW_H3 = [
  'Инструменты и модели',
  'Плагины, коннекторы, MCP и скиллы',
  'Какие задачи передавались AI',
  'Как формировался контекст и ставились задачи',
  'Ключевые промпты',
  'Как проверялся и дорабатывался результат',
  'Где AI ошибался',
  'Что изменено вручную',
  'Время по этапам',
  'Токены',
] as const;

export const HOW_MADE_STACK_H3 = [
  'Frontend и backend',
  'Фреймворки и библиотеки',
  'AI-модели и среды разработки',
  'MCP, плагины, коннекторы и скиллы',
  'Хостинг, база данных и сервисы',
  'Почему такой стек',
] as const;
