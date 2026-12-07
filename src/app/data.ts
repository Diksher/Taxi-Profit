import {
  getAll,
  deleteRecord,
  updateIncomeAndImport,
  deleteIncomeAndImport,
  saveMileageEdit,
  resetAllData as resetDatabaseAllData,
  getById,
  putRecord,
  saveMileage,
  type AppSettingsRecord,
  type CategoryRecord,
  type CardOperationRecord,
  type ImportRecord,
} from "../database/db";
import {
  calculateSummary,
  type DailyIncome,
  type Expense,
  type FinanceSummary,
  type Mileage,
  type Payout,
  type Period,
  type RentRule,
} from "../core/finance";

export function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export async function getFinanceSummary(period: Period): Promise<FinanceSummary> {
  const [incomes, expenses, mileage, payouts, rentRules, settings] = await Promise.all([
    getAll<DailyIncome>("incomes"),
    getAll<Expense>("expenses"),
    getAll<Mileage>("mileage"),
    getAll<Payout>("payouts"),
    getAll<RentRule>("rentRules"),
    getById<AppSettingsRecord>("settings", "main"),
  ]);

  return calculateSummary({
    period,
    incomes,
    expenses,
    mileage,
    payouts,
    settings: {
      rentRules,
      parkCommissionMode: settings?.parkCommissionMode ?? "included_in_report",
      parkCommissionFixedMinor: settings?.parkCommissionFixedMinor ?? 0,
      parkCommissionPercentBps: settings?.parkCommissionPercentBps ?? 0,
    },
  });
}

export async function addExpense(input: Omit<Expense, "id">): Promise<Expense> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new Error("Сумма расхода должна быть больше нуля");
  }
  const record: Expense = { ...input, id: crypto.randomUUID() };
  await putRecord("expenses", record);
  return record;
}

export async function updateExpenseRecord(record: Expense): Promise<void> {
  if (!Number.isSafeInteger(record.amountMinor) || record.amountMinor <= 0) throw new Error("Сумма расхода должна быть больше нуля");
  await putRecord("expenses", record);
}

export async function deleteExpenseRecord(id: string): Promise<void> {
  await deleteRecord("expenses", id);
}

export async function addManualIncome(input: Omit<DailyIncome, "id" | "source" | "confirmed">): Promise<DailyIncome> {
  if (!Number.isSafeInteger(input.accruedIncomeMinor) || input.accruedIncomeMinor < 0) {
    throw new Error("Доход должен быть неотрицательной суммой");
  }
  const record: DailyIncome = {
    ...input,
    id: crypto.randomUUID(),
    source: "manual",
    confirmed: true,
  };
  await putRecord("incomes", record);
  return record;
}

export async function updateIncomeRecord(record: DailyIncome, previousDate: string): Promise<void> {
  if (!Number.isSafeInteger(record.accruedIncomeMinor) || record.accruedIncomeMinor < 0) throw new Error("Доход должен быть неотрицательной суммой");
  for (const [label, amount] of [["Наличные", record.cashMinor], ["Карта", record.cardMinor], ["Комиссия сервиса", record.serviceCommissionMinor], ["Комиссия парка", record.parkCommissionMinor]] as const) {
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error(label + ": укажи неотрицательную сумму");
  }
  await updateIncomeAndImport(record, previousDate);
}

export async function deleteIncomeRecord(id: string): Promise<void> {
  await deleteIncomeAndImport(id);
}

export async function updatePayoutRecord(record: Payout): Promise<void> {
  if (!Number.isSafeInteger(record.amountMinor) || record.amountMinor <= 0) throw new Error("Сумма выплаты должна быть больше нуля");
  await putRecord("payouts", record);
}

export async function deletePayoutRecord(id: string): Promise<void> {
  await deleteRecord("payouts", id);
}

export async function addPayout(input: Omit<Payout, "id">): Promise<Payout> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new Error("Сумма выплаты должна быть больше нуля");
  }
  const record: Payout = { ...input, id: crypto.randomUUID() };
  await putRecord("payouts", record);
  return record;
}

export async function saveDailyMileage(date: string, kilometers: number): Promise<void> {
  await saveMileage({ date: date as Mileage["date"], kilometers });
}

export async function updateMileageRecord(record: Mileage, previousDate: string): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(record.date)) throw new Error("Укажи корректную дату пробега");
  if (record.date !== previousDate) {
    const existing = await getAll<Mileage>("mileage");
    if (existing.some(item => item.date === record.date)) throw new Error("На эту дату пробег уже внесён. Открой существующую запись.");
  }
  await saveMileageEdit(record, previousDate);
}

export async function deleteMileageRecord(date: string): Promise<void> {
  await deleteRecord("mileage", date);
}

export async function getExpenseCategories(): Promise<CategoryRecord[]> {
  return getAll<CategoryRecord>("categories");
}

export async function getExpenseRecords(): Promise<Expense[]> {
  return getAll<Expense>("expenses");
}

export async function getIncomeRecords(): Promise<DailyIncome[]> {
  return getAll<DailyIncome>("incomes");
}

export async function getLastImportedReportDate(): Promise<string | null> {
  const imports = await getAll<ImportRecord>("imports");
  const latest = imports
    .filter((item) => item.status === "confirmed" && /^\d{4}-\d{2}-\d{2}$/.test(item.date))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))[0];
  return latest?.date ?? null;
}

export async function getMileageRecords(): Promise<Mileage[]> {
  return getAll<Mileage>("mileage");
}

export async function getPayoutRecords(): Promise<Payout[]> {
  return getAll<Payout>("payouts");
}

export async function getRentRules(): Promise<RentRule[]> {
  return getAll<RentRule>("rentRules");
}

export async function saveRentRule(rule: RentRule): Promise<void> {
  if (!Number.isSafeInteger(rule.amountMinor) || rule.amountMinor < 0) {
    throw new Error("Сумма аренды должна быть неотрицательной");
  }
  if (!Number.isSafeInteger(rule.percentBps) || rule.percentBps < 0) {
    throw new Error("Процент аренды должен быть неотрицательным");
  }
  const existing = await getAll<RentRule>("rentRules");
  if (existing.length > 0 && rule.effectiveFrom < localDateKey()) {
    throw new Error("Новое правило аренды нельзя датировать прошлым числом: история уже сохранена. Укажите сегодняшнюю или будущую дату.");
  }
  const sameDate = existing.find((item) => item.effectiveFrom === rule.effectiveFrom);
  await putRecord("rentRules", sameDate ? { ...rule, id: sameDate.id } : rule);
}

export async function getAppSettings(): Promise<AppSettingsRecord | undefined> {
  return getById<AppSettingsRecord>("settings", "main");
}

export async function saveAppSettings(settings: AppSettingsRecord): Promise<void> {
  const current = await getAppSettings();
  await putRecord("settings", { ...current, ...settings, initialCardBalanceMinor: settings.initialCardBalanceMinor ?? current?.initialCardBalanceMinor, cardBalanceStartDate: settings.cardBalanceStartDate ?? current?.cardBalanceStartDate });
}

export async function getCardBalance(): Promise<{ balanceMinor: number; initialBalanceMinor: number; startDate: string; withdrawals: CardOperationRecord[] }> {
  const [settings, incomes, operations] = await Promise.all([
    getAppSettings(),
    getAll<DailyIncome>("incomes"),
    getAll<CardOperationRecord>("cardOperations"),
  ]);
  const startDate = settings?.cardBalanceStartDate ?? localDateKey();
  const initialBalanceMinor = settings?.initialCardBalanceMinor ?? 0;
  const incomeMovement = incomes
    .filter(item => item.confirmed && item.date >= startDate)
    .reduce((sum, item) => sum + item.cardMinor - item.serviceCommissionMinor - item.parkCommissionMinor, 0);
  const withdrawals = operations.filter(item => item.date >= startDate);
  const withdrawn = withdrawals.reduce((sum, item) => sum + item.amountMinor, 0);
  return { balanceMinor: initialBalanceMinor + incomeMovement - withdrawn, initialBalanceMinor, startDate, withdrawals };
}

export async function saveInitialCardBalance(amountMinor: number, startDate: string): Promise<void> {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) throw new Error("Начальный баланс должен быть неотрицательной суммой");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new Error("Укажите дату начала учёта");
  const current = await getAppSettings();
  await putRecord("settings", {
    key: "main", currency: "BYN", region: "BY",
    parkCommissionMode: current?.parkCommissionMode ?? "included_in_report",
    parkCommissionFixedMinor: current?.parkCommissionFixedMinor ?? 0,
    parkCommissionPercentBps: current?.parkCommissionPercentBps ?? 0,
    initialCardBalanceMinor: amountMinor,
    cardBalanceStartDate: startDate,
  });
}

export async function addCardWithdrawal(input: Omit<CardOperationRecord, "id" | "kind">): Promise<void> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new Error("Сумма списания должна быть больше нуля");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error("Укажите дату списания");
  await putRecord("cardOperations", { ...input, id: crypto.randomUUID(), kind: "withdrawal" });
}

export async function resetAllData(): Promise<void> {
  await resetDatabaseAllData();
}
