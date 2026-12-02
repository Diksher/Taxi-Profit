import { getAll } from "./db";
import type { DailyIncome, Expense, Mileage, Payout } from "../core/finance";

function csvCell(value: string | number): string {
  const text = String(value);
  return /[;"\\n\\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function money(minor: number): string {
  return (minor / 100).toFixed(2).replace(".", ",");
}

export async function downloadCsvReport(from: string, to: string): Promise<void> {
  const [incomes, expenses, mileage, payouts] = await Promise.all([
    getAll<DailyIncome>("incomes"),
    getAll<Expense>("expenses"),
    getAll<Mileage>("mileage"),
    getAll<Payout>("payouts"),
  ]);
  const rows: Array<Array<string | number>> = [
    ["Тип", "Дата", "Сумма BYN", "Категория / источник", "Подробности"],
  ];

  for (const item of incomes.filter((x) => x.confirmed && x.date >= from && x.date <= to)) {
    rows.push(["Доход", item.date, money(item.accruedIncomeMinor), item.source === "yandex_pro" ? "Яндекс Про" : "Ручной доход",
      `Наличные: ${money(item.cashMinor)}; карта: ${money(item.cardMinor)}; комиссия сервиса: ${money(item.serviceCommissionMinor)}; комиссия парка: ${money(item.parkCommissionMinor)}`]);
  }
  for (const item of expenses.filter((x) => x.date >= from && x.date <= to)) {
    rows.push(["Расход", item.date, money(item.amountMinor), item.category, item.comment ?? ""]);
  }
  for (const item of mileage.filter((x) => x.date >= from && x.date <= to)) {
    rows.push(["Пробег", item.date, item.kilometers.toString(), "Километры", ""]);
  }
  for (const item of payouts.filter((x) => x.date >= from && x.date <= to)) {
    rows.push(["Выплата", item.date, money(item.amountMinor), item.method, item.comment ?? ""]);
  }

  const csv = "\\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\\r\\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `taxi-profit-${from}-${to}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}
