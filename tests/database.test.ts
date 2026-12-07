import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { getLastImportedReportDate } from "../src/app/data";
import {
  addDailyIncome,
  addImportRecord,
  confirmImportedReport,
  getAll,
  openDatabase,
  putRecord,
  replaceSnapshot,
  saveMileage,
  type DatabaseSnapshot,
} from "../src/database/db";

const emptySnapshot: DatabaseSnapshot = {
  incomes: [], expenses: [], mileage: [], payouts: [],
  rentRules: [], imports: [], settings: [], categories: [], cardOperations: [],
};

beforeEach(async () => {
  const db = await openDatabase();
  const tx = db.transaction(
    ["incomes", "expenses", "mileage", "payouts", "rentRules", "imports", "settings", "categories", "cardOperations"],
    "readwrite",
  );
  for (const name of ["incomes", "expenses", "mileage", "payouts", "rentRules", "imports", "settings", "categories", "cardOperations"]) {
    tx.objectStore(name).clear();
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
});

describe("IndexedDB repository", () => {
  it("saves and reads an expense", async () => {
    await putRecord("expenses", { id: "e1", date: "2026-12-01", amountMinor: 1200, category: "fuel" });
    const records = await getAll<{ id: string }>("expenses");
    expect(records).toHaveLength(1);
    expect(records[0].id).toBe("e1");
  });

  it("allows only one Yandex Pro daily report per date", async () => {
    const report = {
      id: "i1", date: "2026-12-01" as const, source: "yandex_pro" as const,
      accruedIncomeMinor: 10000, cashMinor: 0, cardMinor: 0,
      serviceCommissionMinor: 0, parkCommissionMinor: 0,
      passengerPaymentsMinor: 0, confirmed: true,
    };
    await addDailyIncome(report);
    await expect(addDailyIncome({ ...report, id: "i2" })).rejects.toThrow("уже сохранён");
  });

  it("rejects duplicate screenshot hashes and report fingerprints", async () => {
    const record = {
      id: "import-1", date: "2026-12-01", source: "yandex_pro" as const,
      sha256: "hash-1", fingerprint: "report-1", status: "pending" as const,
      createdAt: "2026-12-01T10:00:00.000Z",
    };
    await addImportRecord(record);
    await expect(addImportRecord({ ...record, id: "import-2" })).rejects.toThrow("уже импортирован");
    await expect(addImportRecord({ ...record, id: "import-3", sha256: "hash-2" })).rejects.toThrow("уже импортирован");
  });

  it("saves confirmed income and import metadata as one atomic operation", async () => {
    const income = {
      id: "income-atomic", date: "2026-12-01" as const, source: "yandex_pro" as const,
      accruedIncomeMinor: 7406, cashMinor: 9240, cardMinor: 1740,
      serviceCommissionMinor: 1554, parkCommissionMinor: 2020,
      passengerPaymentsMinor: 10980, confirmed: true,
    };
    const record = {
      id: "import-atomic", date: "2026-12-01", source: "yandex_pro" as const,
      sha256: "atomic-hash", fingerprint: "atomic-fingerprint",
      status: "confirmed" as const, createdAt: "2026-12-01T10:00:00.000Z",
      incomeId: income.id,
    };
    await confirmImportedReport(income, record);
    await expect(confirmImportedReport(
      { ...income, id: "income-duplicate" },
      { ...record, id: "import-duplicate", sha256: "other-hash", fingerprint: "other-fingerprint" },
    )).rejects.toThrow("Дубликат");
    expect(await getAll("incomes")).toHaveLength(1);
    expect(await getAll("imports")).toHaveLength(1);
  });

  it("replaces mileage for the same date instead of creating duplicates", async () => {
    await saveMileage({ date: "2026-12-01", kilometers: 120 });
    await saveMileage({ date: "2026-12-01", kilometers: 135.5 });
    const records = await getAll<{ kilometers: number }>("mileage");
    expect(records).toHaveLength(1);
    expect(records[0].kilometers).toBe(135.5);
  });

  it("restores a complete snapshot atomically", async () => {
    await replaceSnapshot({
      ...emptySnapshot,
      expenses: [{ id: "restored", date: "2026-12-01", amountMinor: 2500, category: "fuel" }],
    });
    const records = await getAll<{ id: string }>("expenses");
    expect(records.map((record) => record.id)).toEqual(["restored"]);
  });
  it("chooses the latest report date, not the most recently imported screenshot", async () => {
    await addImportRecord({
      id: "older-report-imported-later", date: "2026-12-03", source: "yandex_pro",
      sha256: "hash-old", fingerprint: "fingerprint-old", status: "confirmed",
      createdAt: "2026-12-06T09:00:00.000Z",
    });
    await addImportRecord({
      id: "newer-report-imported-earlier", date: "2026-12-05", source: "yandex_pro",
      sha256: "hash-new", fingerprint: "fingerprint-new", status: "confirmed",
      createdAt: "2026-12-05T09:00:00.000Z",
    });
    expect(await getLastImportedReportDate()).toBe("2026-12-05");
  });

});