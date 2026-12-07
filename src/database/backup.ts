import {
  getSnapshot,
  replaceSnapshot,
  type DatabaseSnapshot,
} from "./db";

export interface TaxiProfitBackup {
  app: "taxi-profit";
  schemaVersion: 2;
  exportedAt: string;
  data: DatabaseSnapshot;
}

const DATE_KEY = /^\\d{4}-\\d{2}-\\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_KEY.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function requireString(record: Record<string, unknown>, key: string, section: string): void {
  if (typeof record[key] !== "string" || !(record[key] as string).trim()) {
    throw new Error(`В резервной копии повреждён раздел «${section}»: поле «${key}»`);
  }
}

function requireDate(record: Record<string, unknown>, key: string, section: string): void {
  if (!isDateKey(record[key])) throw new Error(`В резервной копии повреждён раздел «${section}»: некорректная дата «${key}»`);
}

function requireMoney(record: Record<string, unknown>, key: string, section: string, allowZero = true): void {
  const value = record[key];
  if (typeof value !== "number" || !Number.isSafeInteger(value) || (allowZero ? value < 0 : value <= 0)) {
    throw new Error(`В резервной копии повреждён раздел «${section}»: некорректная сумма «${key}»`);
  }
}

function validateRows(data: Record<string, unknown>, section: string, validate: (row: Record<string, unknown>) => void): void {
  const rows = data[section];
  if (!Array.isArray(rows)) throw new Error(`В резервной копии повреждён раздел: ${section}`);
  rows.forEach((value, index) => {
    if (!isRecord(value)) throw new Error(`В резервной копии повреждён раздел «${section}», запись ${index + 1}`);
    validate(value);
  });
}

function validateBackupData(value: unknown): asserts value is DatabaseSnapshot {
  if (!isRecord(value)) throw new Error("В резервной копии отсутствуют данные");
  const data = value;

  validateRows(data, "incomes", row => {
    requireString(row, "id", "incomes"); requireDate(row, "date", "incomes");
    if (row.source !== "yandex_pro" && row.source !== "manual") throw new Error("В резервной копии указан неизвестный источник дохода");
    for (const key of ["accruedIncomeMinor", "cashMinor", "cardMinor", "serviceCommissionMinor", "parkCommissionMinor", "passengerPaymentsMinor"]) requireMoney(row, key, "incomes");
    if (typeof row.confirmed !== "boolean") throw new Error("В резервной копии повреждён признак подтверждения дохода");
    if (row.comment !== undefined && typeof row.comment !== "string") throw new Error("В резервной копии повреждён комментарий дохода");
  });
  validateRows(data, "expenses", row => {
    requireString(row, "id", "expenses"); requireDate(row, "date", "expenses");
    requireMoney(row, "amountMinor", "expenses", false); requireString(row, "category", "expenses");
    if (row.comment !== undefined && typeof row.comment !== "string") throw new Error("В резервной копии повреждён комментарий расхода");
  });
  validateRows(data, "mileage", row => {
    requireDate(row, "date", "mileage");
    if (typeof row.kilometers !== "number" || !Number.isFinite(row.kilometers) || row.kilometers <= 0) throw new Error("В резервной копии указан некорректный пробег");
  });
  validateRows(data, "payouts", row => {
    requireString(row, "id", "payouts"); requireDate(row, "date", "payouts");
    requireMoney(row, "amountMinor", "payouts", false);
    if (!["card", "cash", "other"].includes(String(row.method))) throw new Error("В резервной копии указан неизвестный способ выплаты");
    if (row.comment !== undefined && typeof row.comment !== "string") throw new Error("В резервной копии повреждён комментарий выплаты");
  });
  validateRows(data, "rentRules", row => {
    requireString(row, "id", "rentRules"); requireDate(row, "effectiveFrom", "rentRules");
    if (!["daily", "weekly", "monthly", "percentage", "none"].includes(String(row.mode))) throw new Error("В резервной копии указан неизвестный режим аренды");
    requireMoney(row, "amountMinor", "rentRules"); requireMoney(row, "percentBps", "rentRules");
  });
  validateRows(data, "imports", row => {
    requireString(row, "id", "imports"); requireDate(row, "date", "imports");
    requireString(row, "sha256", "imports"); requireString(row, "fingerprint", "imports"); requireString(row, "createdAt", "imports");
    if (row.source !== "yandex_pro" || !["pending", "confirmed", "rejected", "duplicate"].includes(String(row.status))) throw new Error("В резервной копии повреждена запись импорта");
    if (row.incomeId !== undefined && typeof row.incomeId !== "string") throw new Error("В резервной копии повреждена связь импорта с доходом");
  });
  validateRows(data, "settings", row => {
    if (row.key !== "main" || row.currency !== "BYN" || typeof row.region !== "string") throw new Error("В резервной копии повреждены настройки приложения");
    if (!["included_in_report", "fixed", "percent", "percent_plus_fixed"].includes(String(row.parkCommissionMode))) throw new Error("В резервной копии указан неизвестный режим комиссии парка");
    requireMoney(row, "parkCommissionFixedMinor", "settings"); requireMoney(row, "parkCommissionPercentBps", "settings");
    if (row.initialCardBalanceMinor !== undefined) requireMoney(row, "initialCardBalanceMinor", "settings");
    if (row.cardBalanceStartDate !== undefined && !isDateKey(row.cardBalanceStartDate)) throw new Error("В резервной копии повреждена дата начального баланса");
  });
  validateRows(data, "categories", row => {
    requireString(row, "id", "categories"); requireString(row, "name", "categories");
    if (typeof row.isDefault !== "boolean" || (row.archived !== undefined && typeof row.archived !== "boolean")) throw new Error("В резервной копии повреждена категория расходов");
  });
  if (data.cardOperations === undefined) data.cardOperations = [];
  validateRows(data, "cardOperations", row => {
    requireString(row, "id", "cardOperations"); requireDate(row, "date", "cardOperations");
    requireMoney(row, "amountMinor", "cardOperations", false);
    if (row.kind !== "withdrawal" || typeof row.comment !== "string") throw new Error("В резервной копии повреждена операция по карте");
  });
}

export async function createBackup(): Promise<TaxiProfitBackup> {
  return {
    app: "taxi-profit",
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    data: await getSnapshot(),
  };
}

export async function downloadBackup(): Promise<void> {
  const backup = await createBackup();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `taxi-profit-backup-${backup.exportedAt.slice(0, 10)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function restoreBackupFile(file: File): Promise<void> {
  if (file.size > 25 * 1024 * 1024) {
    throw new Error("Файл резервной копии слишком большой (максимум 25 МБ)");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("Файл резервной копии содержит некорректный JSON");
  }
  if (!isRecord(parsed)) throw new Error("Некорректный файл резервной копии");

  if (parsed.app !== "taxi-profit" || ![1, 2].includes(Number(parsed.schemaVersion))) {
    throw new Error("Файл не является совместимой резервной копией Taxi Profit");
  }
  validateBackupData(parsed.data);
  await replaceSnapshot(parsed.data);
}
