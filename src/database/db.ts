import type { DailyIncome, Expense, Mileage, Payout, RentRule } from "../core/finance";

export const DB_NAME = "taxi-profit";
export const DB_VERSION = 2;

export interface ImportRecord {
  id: string;
  date: string;
  source: "yandex_pro";
  sha256: string;
  fingerprint: string;
  status: "pending" | "confirmed" | "rejected" | "duplicate";
  createdAt: string;
  incomeId?: string;
  note?: string;
}

export interface AppSettingsRecord {
  key: "main";
  initialCardBalanceMinor?: number;
  cardBalanceStartDate?: string;
  currency: "BYN";
  region: string;
  parkCommissionMode: "included_in_report" | "fixed" | "percent" | "percent_plus_fixed";
  parkCommissionFixedMinor: number;
  parkCommissionPercentBps: number;
}

export interface CategoryRecord {
  id: string;
  name: string;
  isDefault: boolean;
  archived?: boolean;
}

export interface CardOperationRecord {
  id: string;
  date: string;
  amountMinor: number;
  kind: "withdrawal";
  comment: string;
}

export interface DatabaseSnapshot {
  incomes: DailyIncome[];
  expenses: Expense[];
  mileage: Mileage[];
  payouts: Payout[];
  rentRules: RentRule[];
  imports: ImportRecord[];
  settings: AppSettingsRecord[];
  categories: CategoryRecord[];
  cardOperations: CardOperationRecord[];
}

type StoreName = keyof DatabaseSnapshot;

const STORE_NAMES: StoreName[] = [
  "incomes", "expenses", "mileage", "payouts",
  "rentRules", "imports", "settings", "categories", "cardOperations",
];

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Ошибка IndexedDB"));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("Транзакция отменена"));
    transaction.onerror = () => reject(transaction.error ?? new Error("Ошибка транзакции"));
  });
}

let databasePromise: Promise<IDBDatabase> | undefined;

export function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB недоступна в этом браузере"));
  }
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("incomes")) {
        const store = db.createObjectStore("incomes", { keyPath: "id" });
        store.createIndex("date", "date");
        store.createIndex("dateSource", ["date", "source"]);
      }
      if (!db.objectStoreNames.contains("expenses")) {
        const store = db.createObjectStore("expenses", { keyPath: "id" });
        store.createIndex("date", "date");
        store.createIndex("category", "category");
      }
      if (!db.objectStoreNames.contains("mileage")) {
        db.createObjectStore("mileage", { keyPath: "date" });
      }
      if (!db.objectStoreNames.contains("payouts")) {
        const store = db.createObjectStore("payouts", { keyPath: "id" });
        store.createIndex("date", "date");
      }
      if (!db.objectStoreNames.contains("rentRules")) {
        const store = db.createObjectStore("rentRules", { keyPath: "id" });
        store.createIndex("effectiveFrom", "effectiveFrom");
      }
      if (!db.objectStoreNames.contains("imports")) {
        const store = db.createObjectStore("imports", { keyPath: "id" });
        store.createIndex("sha256", "sha256", { unique: true });
        store.createIndex("fingerprint", "fingerprint", { unique: true });
        store.createIndex("date", "date");
      }
      if (!db.objectStoreNames.contains("settings")) {
        const store = db.createObjectStore("settings", { keyPath: "key" });
        store.put({
          key: "main",
          currency: "BYN",
          region: "BY",
          parkCommissionMode: "included_in_report",
          parkCommissionFixedMinor: 0,
          parkCommissionPercentBps: 0,
        } satisfies AppSettingsRecord);
      }
      if (!db.objectStoreNames.contains("cardOperations")) {
        const store = db.createObjectStore("cardOperations", { keyPath: "id" });
        store.createIndex("date", "date");
      }
      if (!db.objectStoreNames.contains("categories")) {
        const store = db.createObjectStore("categories", { keyPath: "id" });
        const defaults: CategoryRecord[] = [
          { id: "rent", name: "Аренда автомобиля", isDefault: true },
          { id: "fuel", name: "Топливо", isDefault: true },
          { id: "wash", name: "Мойка", isDefault: true },
          { id: "fleet_extra", name: "Доп. платежи таксопарка", isDefault: true },
          { id: "park_commission", name: "Комиссия таксопарка", isDefault: true },
          { id: "fines", name: "Штрафы", isDefault: true },
          { id: "repair", name: "Ремонт", isDefault: true },
          { id: "parking", name: "Парковка", isDefault: true },
          { id: "other", name: "Прочие расходы", isDefault: true },
        ];
        for (const category of defaults) store.put(category);
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        databasePromise = undefined;
      };
      resolve(db);
    };
    request.onerror = () => {
      databasePromise = undefined;
      reject(request.error ?? new Error("Не удалось открыть базу данных"));
    };
    request.onblocked = () => {
      reject(new Error("Обновление базы заблокировано другой открытой вкладкой"));
    };
  });

  return databasePromise;
}

export async function getAll<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, "readonly");
  const result = await requestResult(tx.objectStore(storeName).getAll()) as T[];
  await transactionDone(tx);
  return result;
}

export async function getById<T>(storeName: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, "readonly");
  const result = await requestResult(tx.objectStore(storeName).get(key)) as T | undefined;
  await transactionDone(tx);
  return result;
}

export async function putRecord<T>(storeName: StoreName, record: T): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, "readwrite");
  tx.objectStore(storeName).put(record);
  await transactionDone(tx);
}

export async function deleteRecord(storeName: StoreName, key: IDBValidKey): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, "readwrite");
  tx.objectStore(storeName).delete(key);
  await transactionDone(tx);
}

export async function updateIncomeAndImport(record: DailyIncome, previousDate: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(["incomes", "imports"], "readwrite");
  const incomes = tx.objectStore("incomes");
  const imports = tx.objectStore("imports");
  if (record.source === "yandex_pro") {
    const sameDate = await requestResult(incomes.index("dateSource").get([record.date, "yandex_pro"])) as DailyIncome | undefined;
    if (sameDate && sameDate.id !== record.id) {
      tx.abort();
      throw new Error("На эту дату уже есть отчёт. Выбери другую дату или исправь существующую запись.");
    }
  }
  incomes.put(record);
  const linked = await requestResult(imports.index("date").getAll(previousDate)) as ImportRecord[];
  for (const item of linked) {
    if (item.incomeId === record.id) imports.put({ ...item, date: record.date });
  }
  await transactionDone(tx);
}

export async function deleteIncomeAndImport(id: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(["incomes", "imports"], "readwrite");
  tx.objectStore("incomes").delete(id);
  const imports = tx.objectStore("imports");
  const all = await requestResult(imports.getAll()) as ImportRecord[];
  for (const item of all) if (item.incomeId === id) imports.delete(item.id);
  await transactionDone(tx);
}

export async function saveMileageEdit(record: Mileage, previousDate: string): Promise<void> {
  if (!Number.isFinite(record.kilometers) || record.kilometers <= 0) {
    throw new Error("Пробег за рабочий день должен быть больше нуля");
  }
  const db = await openDatabase();
  const tx = db.transaction("mileage", "readwrite");
  const store = tx.objectStore("mileage");
  if (previousDate !== record.date) store.delete(previousDate);
  store.put(record);
  await transactionDone(tx);
}

export async function addDailyIncome(record: DailyIncome): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction("incomes", "readwrite");
  const store = tx.objectStore("incomes");
  const existing = await requestResult(store.index("date").getAll(record.date)) as DailyIncome[];
  if (record.source === "yandex_pro" && existing.some((item) => item.source === "yandex_pro")) {
    tx.abort();
    throw new Error("Отчёт Яндекс Про за эту дату уже сохранён. Откройте существующую запись для исправления.");
  }
  store.add(record);
  await transactionDone(tx);
}

export async function confirmImportedReport(
  income: DailyIncome,
  importRecord: ImportRecord,
): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(["incomes", "imports"], "readwrite");
  const incomes = tx.objectStore("incomes");
  const imports = tx.objectStore("imports");
  const [sameDate, sameHash, sameFingerprint] = await Promise.all([
    requestResult(incomes.index("dateSource").get([income.date, "yandex_pro"])),
    requestResult(imports.index("sha256").get(importRecord.sha256)),
    requestResult(imports.index("fingerprint").get(importRecord.fingerprint)),
  ]);
  if (sameDate || sameHash || sameFingerprint) {
    tx.abort();
    throw new Error("Дубликат: дневной отчёт или скриншот уже сохранён");
  }
  incomes.add(income);
  imports.add(importRecord);
  await transactionDone(tx);
}

export async function addImportRecord(record: ImportRecord): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction("imports", "readwrite");
  const store = tx.objectStore("imports");
  const [sameHash, sameFingerprint] = await Promise.all([
    requestResult(store.index("sha256").get(record.sha256)),
    requestResult(store.index("fingerprint").get(record.fingerprint)),
  ]);
  if (sameHash || sameFingerprint) {
    tx.abort();
    throw new Error("Этот скриншот или такой же дневной отчёт уже импортирован");
  }
  store.add(record);
  await transactionDone(tx);
}

export async function saveMileage(record: Mileage): Promise<void> {
  if (!Number.isFinite(record.kilometers) || record.kilometers <= 0) {
    throw new Error("Пробег за рабочий день должен быть больше нуля");
  }
  await putRecord("mileage", record);
}

export async function getSnapshot(): Promise<DatabaseSnapshot> {
  const [incomes, expenses, mileage, payouts, rentRules, imports, settings, categories, cardOperations] = await Promise.all([
    getAll<DailyIncome>("incomes"),
    getAll<Expense>("expenses"),
    getAll<Mileage>("mileage"),
    getAll<Payout>("payouts"),
    getAll<RentRule>("rentRules"),
    getAll<ImportRecord>("imports"),
    getAll<AppSettingsRecord>("settings"),
    getAll<CategoryRecord>("categories"),
    getAll<CardOperationRecord>("cardOperations"),
  ]);
  return { incomes, expenses, mileage, payouts, rentRules, imports, settings, categories, cardOperations };
}


export async function resetAllData(): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_NAMES, "readwrite");
  for (const name of STORE_NAMES) tx.objectStore(name).clear();
  tx.objectStore("settings").put({ key: "main", currency: "BYN", region: "BY", parkCommissionMode: "included_in_report", parkCommissionFixedMinor: 0, parkCommissionPercentBps: 0 } satisfies AppSettingsRecord);
  const defaults: CategoryRecord[] = [
    { id: "rent", name: "Аренда автомобиля", isDefault: true },
    { id: "fuel", name: "Топливо", isDefault: true },
    { id: "wash", name: "Мойка", isDefault: true },
    { id: "fleet_extra", name: "Доп. платежи таксопарка", isDefault: true },
    { id: "park_commission", name: "Комиссия таксопарка", isDefault: true },
    { id: "fines", name: "Штрафы", isDefault: true },
    { id: "repair", name: "Ремонт", isDefault: true },
    { id: "parking", name: "Парковка", isDefault: true },
    { id: "other", name: "Прочие расходы", isDefault: true },
  ];
  for (const category of defaults) tx.objectStore("categories").put(category);
  await transactionDone(tx);
}

export async function replaceSnapshot(snapshot: DatabaseSnapshot): Promise<void> {
  for (const name of STORE_NAMES) {
    if (!Array.isArray(snapshot[name])) throw new Error(`В резервной копии отсутствует раздел: ${name}`);
  }
  const db = await openDatabase();
  const tx = db.transaction(STORE_NAMES, "readwrite");
  for (const name of STORE_NAMES) {
    const store = tx.objectStore(name);
    store.clear();
    for (const record of snapshot[name] as Array<unknown>) store.put(record);
  }
  await transactionDone(tx);
}

export async function clearDatabaseConnection(): Promise<void> {
  const db = await openDatabase();
  db.close();
  databasePromise = undefined;
}