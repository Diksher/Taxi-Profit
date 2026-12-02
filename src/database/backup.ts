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
  const parsed: unknown = JSON.parse(await file.text());
  if (!parsed || typeof parsed !== "object") throw new Error("Некорректный файл резервной копии");

  const backup = parsed as Partial<TaxiProfitBackup>;
  if (backup.app !== "taxi-profit" || ![1, 2].includes(backup.schemaVersion ?? 0) || !backup.data) {
    throw new Error("Файл не является совместимой резервной копией Taxi Profit");
  }

  const required = ["incomes", "expenses", "mileage", "payouts", "rentRules", "imports", "settings", "categories"] as const;
  for (const key of required) {
    if (!Array.isArray(backup.data[key])) throw new Error(`В резервной копии повреждён раздел: ${key}`);
  }

  const migrated = { ...backup.data, cardOperations: Array.isArray((backup.data as DatabaseSnapshot).cardOperations) ? (backup.data as DatabaseSnapshot).cardOperations : [] };\n  await replaceSnapshot(migrated);
}