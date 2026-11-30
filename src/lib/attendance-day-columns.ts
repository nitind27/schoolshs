export type DayColumnKind = "sunday" | "holiday" | "manual";

export type DayColumn = {
  day: number;
  date: string;
  kind: DayColumnKind;
  /** Default label shown in the editor (Sunday or the holiday name). */
  title: string;
  /** Text that prints in the column. Empty means no banner. */
  message: string;
  /** School holiday row id — removable from the patrak editor. */
  holidayId?: string;
  /** True when staff can remove this column (manual / school holiday). */
  removable?: boolean;
};

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export function cleanAttendanceDayNotes(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!DATE_KEY.test(key)) continue;
    if (typeof value !== "string") continue;
    out[key] = value.replace(/\s+/g, " ").trim().slice(0, 40);
  }
  return out;
}

export function monthDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function isSunday(year: number, month: number, day: number): boolean {
  return new Date(year, month - 1, day).getDay() === 0;
}

export function buildMonthDayColumns(opts: {
  year: number;
  month: number;
  holidays: {
    id?: string;
    date: string;
    name: string;
    nameGu?: string | null;
    type?: string | null;
  }[];
  saved: Record<string, string>;
}): DayColumn[] {
  const holidayByDate = new Map<
    string,
    { title: string; id?: string; type?: string | null }
  >();
  for (const holiday of opts.holidays) {
    const label = (holiday.nameGu || holiday.name || "").trim();
    if (!label) continue;
    holidayByDate.set(holiday.date, {
      title: label,
      id: holiday.id,
      type: holiday.type,
    });
  }

  const last = daysInMonth(opts.year, opts.month);
  const columns: DayColumn[] = [];
  const seen = new Set<string>();

  for (let day = 1; day <= last; day++) {
    const date = monthDateKey(opts.year, opts.month, day);
    const holiday = holidayByDate.get(date);
    const sunday = isSunday(opts.year, opts.month, day);
    const savedHas = Object.prototype.hasOwnProperty.call(opts.saved, date);
    const savedMsg = savedHas ? opts.saved[date] : undefined;

    // Manual note on a normal weekday (no holiday row, not Sunday)
    const manualOnly = !holiday && !sunday && savedHas && Boolean((savedMsg || "").trim());

    if (!holiday && !sunday && !manualOnly) continue;

    let kind: DayColumnKind = "sunday";
    let title = "રવિવાર";
    let holidayId: string | undefined;
    let removable = false;

    if (holiday) {
      kind = holiday.type === "school" ? "manual" : "holiday";
      title = holiday.title;
      holidayId = holiday.id;
      removable = holiday.type === "school";
    } else if (manualOnly) {
      kind = "manual";
      title = (savedMsg || "").trim() || "રજા";
      removable = true;
    }

    const message = savedHas ? (savedMsg as string) : title;
    columns.push({ day, date, kind, title, message, holidayId, removable });
    seen.add(date);
  }

  // Safety: any leftover saved dates in this month
  for (const [date, message] of Object.entries(opts.saved)) {
    if (seen.has(date)) continue;
    if (!date.startsWith(`${opts.year}-${String(opts.month).padStart(2, "0")}-`)) continue;
    if (!message.trim()) continue;
    const day = parseInt(date.slice(8), 10);
    if (!Number.isFinite(day) || day < 1 || day > last) continue;
    columns.push({
      day,
      date,
      kind: "manual",
      title: message.trim(),
      message,
      removable: true,
    });
  }

  columns.sort((a, b) => a.day - b.day);
  return columns;
}

/** Academic year e.g. 2026-27 from ISO date (Apr–Mar). */
export function academicYearFromDate(isoDate: string): string {
  const d = new Date(isoDate);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  if (m >= 4) return `${y}-${String(y + 1).slice(2)}`;
  return `${y - 1}-${String(y).slice(2)}`;
}
