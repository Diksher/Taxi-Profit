import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addDailyIncome,
  getAll,
  openDatabase,
  putRecord,
  replaceSnapshot,
  saveMileage,
  type DatabaseSnapshot,
} from "../src/database/db";

const emptySnapshot: DatabaseSnapshot = {
  incomes: [], expenses: [], mileage: [], payouts: [],
  rentRules: [], imports: [], settings: [], categories: [],
};

beforeEach(async () => {
  const db = await openDatabase();
  const tx = db.transaction(
    ["incomes", "expenses", "mileage", "payouts", "rentRules", "imports", "settings", "categories"],
    "readwrite",
  );
  for (const name of ["incomes", "expenses", "mileage", "payouts", "rentRules", "imports", "settings", "categories"]) {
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
});