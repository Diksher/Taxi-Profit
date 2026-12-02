import "./styles.css";
import { formatBYN, type DateKey } from "./core/finance";
import { getFinanceSummary, localDateKey } from "./app/data";

const today = localDateKey() as DateKey;
const sections = [
  { id: "home", label: "Главная", icon: "⌂" },
  { id: "import", label: "Импорт", icon: "▧" },
  { id: "expenses", label: "Расходы", icon: "↗" },
  { id: "stats", label: "Статистика", icon: "▥" },
  { id: "settings", label: "Настройки", icon: "⚙" },
] as const;

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Не найден корневой элемент приложения");

function renderShell(content: string): void {
  app!.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="brand-mark">TP</div>
        <div><strong>Taxi Profit</strong><span>Ваш реальный заработок</span></div>
        <span class="offline-pill"><i></i> На устройстве</span>
      </header>
      <main class="content" id="screen-content">${content}</main>
      <nav class="bottom-nav" aria-label="Основная навигация">
        ${sections.map((section, index) => `
          <button class="nav-item ${index === 0 ? "active" : ""}" data-section="${section.id}">
            <span>${section.icon}</span><small>${section.label}</small>
          </button>`).join("")}
      </nav>
    </div>
  `;

  app!.querySelectorAll<HTMLButtonElement>("[data-section]").forEach((button) => {
    button.addEventListener("click", () => {
      app!.querySelectorAll(".nav-item").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      const section = sections.find((item) => item.id === button.dataset.section);
      if (section?.id === "home") void renderDashboard();
      else {
        const target = app!.querySelector<HTMLElement>("#screen-content");
        if (target) target.innerHTML = `
          <p class="eyebrow">TAXI PROFIT</p>
          <h1>${section?.label ?? ""}</h1>
          <section class="empty-state"><strong>Раздел в разработке</strong><p>Локальное хранилище уже подготовлено. Следующим шагом подключим сюда рабочие формы и списки.</p></section>`;
      }
    });
  });
}

async function renderDashboard(): Promise<void> {
  const target = app!.querySelector<HTMLElement>("#screen-content");
  if (!target) return;
  target.innerHTML = '<p class="muted">Загружаем данные с устройства…</p>';

  try {
    const summary = await getFinanceSummary({ from: today, to: today });
    target.innerHTML = `
      <p class="eyebrow">ФИНАНСЫ ЗА СЕГОДНЯ</p>
      <h1>Чистая прибыль</h1>
      <section class="profit-card">
        <span class="muted">Сегодня</span>
        <strong class="profit-value">${formatBYN(summary.profitMinor)}</strong>
        <span class="muted">После аренды и всех расходов</span>
      </section>
      <div class="section-heading"><h2>Быстрые действия</h2></div>
      <div class="action-grid">
        <button data-action="import"><b>＋</b><span>Скриншот</span></button>
        <button data-action="expense"><b>−</b><span>Расход</span></button>
        <button data-action="income"><b>↗</b><span>Доход / выплата</span></button>
        <button data-action="mileage"><b>⌁</b><span>Пробег</span></button>
      </div>
      <div class="section-heading"><h2>Показатели</h2><span class="muted">BYN</span></div>
      <div class="metrics-grid">
        <article><span>Начисленный доход</span><strong>${formatBYN(summary.incomeMinor)}</strong></article>
        <article><span>Расходы с арендой</span><strong>${formatBYN(summary.expensesMinor)}</strong></article>
        <article><span>Пробег</span><strong>${summary.kilometers.toLocaleString("ru-RU")} км</strong></article>
        <article><span>Прибыль на 1 км</span><strong>${summary.profitPerKm === null ? "—" : formatBYN(Math.round(summary.profitPerKm * 100))}</strong></article>
      </div>
      <p class="notice">Данные хранятся на этом устройстве. Пока записей нет — показатели равны нулю.</p>
    `;
  } catch (error) {
    target.innerHTML = `<section class="empty-state"><strong>Не удалось открыть локальные данные</strong><p>${error instanceof Error ? error.message : "Неизвестная ошибка"}</p></section>`;
  }
}

renderShell('<p class="muted">Запуск Taxi Profit…</p>');
void renderDashboard();

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/service-worker.js");
  });
}
