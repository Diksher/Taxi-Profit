/**
 * Финансовое ядро Taxi Profit.
 * Все денежные суммы хранятся в целых копейках (minor units).
 * Доходы в отчётах Яндекс Про уже содержат удержанные комиссии.
 */

export type DateKey = `${number}-${string}-${string}`;

export type RentMode = "daily" | "weekly" | "monthly" | "percentage" | "none";
export type ParkCommissionMode =
  | "included_in_report"
  | "fixed"
  | "percent"
  | "percent_plus_fixed";

export interface DailyIncome {
  id: string;
  date: DateKey;
  source: "yandex_pro" | "manual";
  /** Подтверждённый доход после удержаний агрегатора и парка, в копейках. */
  accruedIncomeMinor: number;
  cashMinor: number;
  cardMinor: number;
  serviceCommissionMinor: number;
  parkCommissionMinor: number;
  /** Сумма оплат пассажиров; справочное поле, не прибавляется к доходу. */
  passengerPaymentsMinor: number;
  vatMinor?: number;
  comment?: string;
  confirmed: boolean;
}

export interface Expense {
  id: string;
  date: DateKey;
  amountMinor: number;
  category: string;
  comment?: string;
}

export interface Mileage {
  date: DateKey;
  kilometers: number;
}

export interface Payout {
  id: string;
  date: DateKey;
  amountMinor: number;
  method: "card" | "cash" | "other";
  comment?: string;
}

export interface RentRule {
  id: string;
  effectiveFrom: DateKey;
  mode: RentMode;
  /** Сумма в копейках для daily/weekly/monthly/fixed part. */
  amountMinor: number;
  /** Процент в базисных пунктах: 1000 = 10%. */
  percentBps: number;
}

export interface FinanceSettings {
  rentRules: RentRule[];
  parkCommissionMode: ParkCommissionMode;
  parkCommissionFixedMinor: number;
  parkCommissionPercentBps: number;
}

export interface Period {
  from: DateKey;
  to: DateKey;
}

export interface FinanceSummary {
  incomeMinor: number;
  expensesMinor: number;
  rentMinor: number;
  profitMinor: number;
  kilometers: number;
  incomePerKm: number | null;
  profitPerKm: number | null;
  averageProfitPerCalendarDayMinor: number;
  averageProfitPerWorkingDayMinor: number | null;
  payoutsMinor: number;
  expectedBalanceMinor: number;
  calendarDays: number;
  workingDays: number;
}

const DAY_MS = 86_400_000;

function assertDateKey(value: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new Error(`Некорректная дата: ${value}`);
  }
}

function toUtc(date: DateKey): number {
  assertDateKey(date);
  return Date.parse(`${date}T00:00:00Z`);
}

function dateKey(timestamp: number): DateKey {
  return new Date(timestamp).toISOString().slice(0, 10) as DateKey;
}

function daysInMonth(date: DateKey): number {
  const [year, month] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function roundMinor(value: number): number {
  return Math.round(value + Number.EPSILON);
}

function assertMinor(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label}: сумма должна быть целым неотрицательным числом копеек`);
  }
}

export function countCalendarDays(period: Period): number {
  const from = toUtc(period.from);
  const to = toUtc(period.to);
  if (to < from) throw new Error("Дата окончания периода раньше даты начала");
  return Math.floor((to - from) / DAY_MS) + 1;
}

function activeRentRule(rules: RentRule[], date: DateKey): RentRule | undefined {
  return [...rules]
    .filter((rule) => rule.effectiveFrom <= date)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
}

/** Считает аренду за период, включая выходные. Округление выполняется один раз в конце. */
export function calculateRentMinor(
  period: Period,
  rules: RentRule[],
  dailyIncome: Map<DateKey, number> = new Map(),
): number {
  const sorted = [...rules].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  let total = 0;
  const start = toUtc(period.from);
  const days = countCalendarDays(period);

  for (let index = 0; index < days; index += 1) {
    const date = dateKey(start + index * DAY_MS);
    const rule = activeRentRule(sorted, date);
    if (!rule || rule.mode === "none") continue;

    assertMinor(rule.amountMinor, "Аренда");
    if (!Number.isSafeInteger(rule.percentBps) || rule.percentBps < 0) {
      throw new Error("Процент аренды должен быть неотрицательным целым числом");
    }

    switch (rule.mode) {
      case "daily":
        total += rule.amountMinor;
        break;
      case "weekly":
        total += rule.amountMinor / 7;
        break;
      case "monthly":
        total += rule.amountMinor / daysInMonth(date);
        break;
      case "percentage":
        total += (dailyIncome.get(date) ?? 0) * rule.percentBps / 10_000;
        break;
    }
  }

  return roundMinor(total);
}

function inPeriod(date: DateKey, period: Period): boolean {
  return date >= period.from && date <= period.to;
}

/**
 * Комиссии из Яндекс Про не вычитаются повторно.
 * Категория park_commission также исключается из расходов, если комиссия уже учтена в отчёте.
 */
export function calculateSummary(input: {
  period: Period;
  incomes: DailyIncome[];
  expenses: Expense[];
  mileage: Mileage[];
  payouts: Payout[];
  settings: FinanceSettings;
}): FinanceSummary {
  const { period, incomes, expenses, mileage, payouts, settings } = input;
  const periodIncomes = incomes.filter((item) => item.confirmed && inPeriod(item.date, period));
  const incomeMinor = periodIncomes.reduce((sum, item) => {
    assertMinor(item.accruedIncomeMinor, "Доход");
    return sum + item.accruedIncomeMinor;
  }, 0);

  const dailyIncome = new Map<DateKey, number>();
  for (const item of periodIncomes) {
    dailyIncome.set(item.date, (dailyIncome.get(item.date) ?? 0) + item.accruedIncomeMinor);
  }

  const rentMinor = calculateRentMinor(period, settings.rentRules, dailyIncome);
  const parkCommissionFixedMinor = settings.parkCommissionFixedMinor ?? 0;
  const parkCommissionPercentBps = settings.parkCommissionPercentBps ?? 0;
  assertMinor(parkCommissionFixedMinor, "Фиксированная комиссия парка");
  if (!Number.isSafeInteger(parkCommissionPercentBps) || parkCommissionPercentBps < 0) {
    throw new Error("Процент комиссии парка должен быть неотрицательным целым числом");
  }
  const calculatedParkCommissionMinor = settings.parkCommissionMode === "included_in_report" ? 0 :
    periodIncomes.filter((item) => item.source === "yandex_pro").reduce((sum, item) => {
      const percentPart = Math.round(item.passengerPaymentsMinor * parkCommissionPercentBps / 10_000);
      const fixedPart = settings.parkCommissionMode === "fixed" || settings.parkCommissionMode === "percent_plus_fixed"
        ? parkCommissionFixedMinor : 0;
      const variablePart = settings.parkCommissionMode === "percent" || settings.parkCommissionMode === "percent_plus_fixed"
        ? percentPart : 0;
      return sum + fixedPart + variablePart;
    }, 0);
  const periodExpenses = expenses.filter((item) => {
    if (!inPeriod(item.date, period) || item.category === "park_commission") return false;
    const rentRule = activeRentRule(settings.rentRules, item.date);
    if (item.category === "rent" && rentRule && rentRule.mode !== "none") return false;
    return true;
  });
  const ordinaryExpensesMinor = periodExpenses.reduce((sum, item) => {
    assertMinor(item.amountMinor, "Расход");
    return sum + item.amountMinor;
  }, 0);
  const expensesMinor = ordinaryExpensesMinor + rentMinor + calculatedParkCommissionMinor;
  const profitMinor = incomeMinor - expensesMinor;

  const kilometers = mileage
    .filter((item) => inPeriod(item.date, period))
    .reduce((sum, item) => {
      if (!Number.isFinite(item.kilometers) || item.kilometers < 0) {
        throw new Error("Пробег должен быть неотрицательным числом");
      }
      return sum + item.kilometers;
    }, 0);

  const calendarDays = countCalendarDays(period);
  const workingDays = new Set(periodIncomes.filter((item) => item.accruedIncomeMinor > 0).map((item) => item.date)).size;
  const payoutsMinor = payouts
    .filter((item) => inPeriod(item.date, period))
    .reduce((sum, item) => {
      assertMinor(item.amountMinor, "Выплата");
      return sum + item.amountMinor;
    }, 0);

  return {
    incomeMinor,
    expensesMinor,
    rentMinor,
    profitMinor,
    kilometers,
    incomePerKm: kilometers > 0 ? incomeMinor / 100 / kilometers : null,
    profitPerKm: kilometers > 0 ? profitMinor / 100 / kilometers : null,
    averageProfitPerCalendarDayMinor: roundMinor(profitMinor / calendarDays),
    averageProfitPerWorkingDayMinor: workingDays > 0 ? roundMinor(profitMinor / workingDays) : null,
    payoutsMinor,
    expectedBalanceMinor: incomeMinor - payoutsMinor,
    calendarDays,
    workingDays,
  };
}

export function formatBYN(minor: number): string {
  return new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minor / 100) + " BYN";
}