import type { DateKey } from "../core/finance";
export interface ParsedYandexReport {
  date: DateKey | null; accruedIncomeMinor: number | null; cashMinor: number | null;
  cardMinor: number | null; commissionDiscountMinor: number; serviceCommissionMinor: number | null; parkCommissionMinor: number | null;
  vatMinor: number | null; confidence: number; rawText: string;
}
const MONTHS: Record<string, number> = { января:1, февраля:2, марта:3, апреля:4, мая:5, июня:6, июля:7, августа:8, сентября:9, октября:10, ноября:11, декабря:12 };
const MONTH_PATTERN = Object.keys(MONTHS).join("|");
const MONEY_PATTERN = "([−–-]?\\s*[0-9Оо]+(?:[ \\u00a0][0-9Оо]{3})*(?:[.,][0-9Оо]{1,2})?)";
const LABELS = [
  /(?:картой|по\s+карте|безнал(?:ичн\w*)?)/i,
  /наличн(?:ыми|ые|ым)?/i,
  /скидка\s+на\s+комисси[юи]/i,
  /комисси[яи]\s+сервиса/i,
  /доп\.?\s*услуг[а-яё]*/i,
  /комисси[яи]\s+(?:партн[её]ра|парка)|комисси[яи]\s+парт/i,
];
function toDateKey(year:number, month:number, day:number):DateKey|null {
  const d = new Date(Date.UTC(year,month-1,day));
  if(d.getUTCFullYear()!==year || d.getUTCMonth()!==month-1 || d.getUTCDate()!==day) return null;
  return (String(year)+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0")) as DateKey;
}
function parseDate(text:string):DateKey|null {
  const normalized=text.toLowerCase().replace(/ё/g,"е");
  const russian=normalized.match(new RegExp("(?:^|[^\\p{L}\\d])(\\d{1,2})[\\s.,;:]+("+MONTH_PATTERN+")(?:\\s+(20\\d{2}))?(?=$|[^\\p{L}])","iu"));
  if(russian) {
    const d=toDateKey(Number(russian[3]??new Date().getFullYear()),MONTHS[russian[2]],Number(russian[1]));
    if(d) return d;
  }
  const numeric=text.match(/(?:^|[^0-9])(\d{1,2})[./-](\d{1,2})[./-](20\d{2})(?:$|[^0-9])/);
  return numeric ? toDateKey(Number(numeric[3]),Number(numeric[2]),Number(numeric[1])) : null;
}
function parseAmount(value:string):number|null {
  const n=value.replace(/[−–]/g,"-").replace(/[ \u00a0]/g,"").replace(/[Оо]/g,"0").replace(",",".");
  const amount=Number(n.replace(/^-/, ""));
  return Number.isFinite(amount)?Math.round(amount*100):null;
}
function moneyFor(rawText:string,label:RegExp):number|null {
  const normalized=rawText.replace(/\r/g,"").replace(/[\t]+/g," ");
  const match=label.exec(normalized);
  if(!match || match.index===undefined) return null;
  const tail=normalized.slice(match.index+match[0].length,match.index+match[0].length+140);
  let boundary=tail.length;
  for(const other of LABELS) { const next=other.exec(tail); if(next && next.index<boundary) boundary=next.index; }
  const amount=tail.slice(0,boundary).match(new RegExp(MONEY_PATTERN));
  return amount?parseAmount(amount[1]):null;
}
export function parseYandexReport(rawText:string,confidence:number):ParsedYandexReport {
  const cashMinor=moneyFor(rawText,/наличн(?:ыми|ые|ым)?/i);
  const baseCardMinor=moneyFor(rawText,/(?:картой|по\s+карте|безнал(?:ичн\w*)?)/i);
  const commissionDiscountMinor=moneyFor(rawText,/скидка\s+на\s+комисси[юи]/i)??0;
  const cardMinor=baseCardMinor===null ? null : baseCardMinor+commissionDiscountMinor;
  const baseServiceCommissionMinor=moneyFor(rawText,/комисси[яи]\s+сервиса/i);
  const additionalServicesMinor=moneyFor(rawText,/доп\.?\s*услуг[а-яё]*/i);
  const serviceCommissionMinor=baseServiceCommissionMinor===null
    ? additionalServicesMinor
    : baseServiceCommissionMinor+(additionalServicesMinor??0);
  const parkCommissionMinor=moneyFor(rawText,/комисси[яи]\s+(?:партн[её]ра|парка)|комисси[яи]\s+парт/i);
  const calculatedIncome = cashMinor!==null && cardMinor!==null && serviceCommissionMinor!==null && parkCommissionMinor!==null
    ? cashMinor + cardMinor - serviceCommissionMinor - parkCommissionMinor
    : null;
  return {
    date:parseDate(rawText), accruedIncomeMinor: calculatedIncome!==null && calculatedIncome>=0 ? calculatedIncome : null,
    cashMinor, cardMinor, commissionDiscountMinor, serviceCommissionMinor, parkCommissionMinor,
    vatMinor:null, confidence, rawText,
  };
}
export function makeReportFingerprint(report:ParsedYandexReport):string {
  return ["yandex_pro",report.date??"no-date",report.accruedIncomeMinor??"?",report.cashMinor??"?",
    report.cardMinor??"?",report.commissionDiscountMinor,report.serviceCommissionMinor??"?",report.parkCommissionMinor??"?",report.vatMinor??"?"].join("|");
}
