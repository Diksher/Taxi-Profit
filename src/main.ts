import "./styles.css";
import { calculateSummary, formatBYN, type DateKey } from "./core/finance";

const today = new Date().toISOString().slice(0, 10) as DateKey;
const summary = calculateSummary({
  period: { from: today, to: today },
  incomes: [],
  expenses: [],
  mileage: [],
  payouts: [],
  settings: { rentRules: [], parkCommissionMode: "included_in_report" },
});

const sections = [
  { id: "home", label: "Главная", icon: "⌂" },
  { id: "import", label: "Импорт", icon: "▧" },
  { id: "expenses", label: "Расходы", icon: "↗" },
  { id: "stats", label: "Статистика", icon: "▥" },
  { id: "settings", label: "Настройки", icon: "⚙" },
] as const;

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Не найден корневой элемент приложения");

app.innerHTML = `
  <div class="app-shell">
    <header class="topbar">
      <div class="brand-mark">TP</div>
      <div><strong>Taxi Profit</strong><span>Ваш реальный заработок</span></div>
      <span class="offline-pill"><i></i> Локально</span>
    </header>
    <main class="content" id="screen-content">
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
        <article><span>Доход Яндекс Про</span><strong>0,00</strong></article>
        <article><span>Расходы</span><strong>0,00</strong></article>
        <article><span>Пробег</span><strong>0 км</strong></article>
        <article><span>Прибыль на 1 км</span><strong>—</strong></article>
      </div>
      <p class="notice">Это начальный каркас. Данные появятся после добавления и подтверждения записей.</p>
    </main>
    <nav class="bottom-nav" aria-label="Основная навигация">
      ${sections.map((section, index) => `
        <button class="nav-item ${index === 0 ? "active" : ""}" data-section="${section.id}">
          <span>${section.icon}</span><small>${section.label}</small>
        </button>`).join("")}
    </nav>
  </div>
`;

app.querySelectorAll<HTMLButtonElement>("[data-section]").forEach((button) => {
  button.addEventListener("click", () => {
    app.querySelectorAll(".nav-item").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    const label = sections.find((section) => section.id === button.dataset.section)?.label ?? "";
    const content = app.querySelector<HTMLElement>("#screen-content");
    if (content) {
      content.innerHTML = `<p class="eyebrow">TAXI PROFIT</p><h1>${label}</h1><section class="empty-state"><strong>Раздел готовится</strong><p>Подключим этот экран на следующем этапе разработки.</p></section>`;
    }
  });
});

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/service-worker.js");
  });
}