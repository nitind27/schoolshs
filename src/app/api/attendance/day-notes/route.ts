import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireStaffAuth } from "@/lib/auth";
import {
  academicYearFromDate,
  buildMonthDayColumns,
  cleanAttendanceDayNotes,
  monthDateKey,
  daysInMonth,
} from "@/lib/attendance-day-columns";

function monthParts(search: URLSearchParams | { month?: unknown; year?: unknown }) {
  const monthRaw = "get" in search ? search.get("month") : search.month;
  const yearRaw = "get" in search ? search.get("year") : search.year;
  const month = parseInt(String(monthRaw || ""), 10);
  const year = parseInt(String(yearRaw || ""), 10);
  if (!Number.isFinite(month) || month < 1 || month > 12) return null;
  if (!Number.isFinite(year) || year < 2000 || year > 2100) return null;
  return { month, year };
}

async function loadHolidays(schoolId: string, year: number, month: number) {
  const monthKey = `${year}-${String(month).padStart(2, "0")}`;
  return prisma.holiday.findMany({
    where: {
      schoolId,
      date: { gte: `${monthKey}-01`, lte: `${monthKey}-31` },
      type: { in: ["public", "school"] },
    },
    select: { id: true, date: true, name: true, nameGu: true, type: true },
  });
}

async function loadSaved(schoolId: string) {
  const settings = await prisma.schoolSettings.findFirst({
    where: { schoolId },
    select: { id: true, attendanceDayNotesJson: true },
  });
  return {
    settings,
    saved: cleanAttendanceDayNotes(settings?.attendanceDayNotesJson),
  };
}

async function writeSaved(
  schoolId: string,
  schoolName: string | undefined,
  settings: { id: string } | null,
  saved: Record<string, string>,
) {
  if (settings) {
    await prisma.schoolSettings.update({
      where: { id: settings.id },
      data: { attendanceDayNotesJson: saved },
    });
  } else {
    await prisma.schoolSettings.create({
      data: {
        schoolId,
        schoolName: schoolName || "My School",
        attendanceDayNotesJson: saved,
      },
    });
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireStaffAuth();
    const parts = monthParts(request.nextUrl.searchParams);
    if (!parts) {
      return NextResponse.json({ error: "month and year are required" }, { status: 400 });
    }
    const [holidays, { saved }] = await Promise.all([
      loadHolidays(session.schoolId, parts.year, parts.month),
      loadSaved(session.schoolId),
    ]);
    return NextResponse.json({
      columns: buildMonthDayColumns({
        year: parts.year,
        month: parts.month,
        holidays,
        saved,
      }),
      daysInMonth: daysInMonth(parts.year, parts.month),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/attendance/day-notes", error);
    return NextResponse.json({ error: "Failed to load day notes" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await requireStaffAuth();
    const body = await request.json().catch(() => ({}));
    const parts = monthParts({ month: body.month, year: body.year });
    if (!parts) {
      return NextResponse.json({ error: "month and year are required" }, { status: 400 });
    }

    const action = String(body.action || "save");
    const last = daysInMonth(parts.year, parts.month);
    const { settings, saved } = await loadSaved(session.schoolId);

    if (action === "add") {
      const day = parseInt(String(body.day || ""), 10);
      const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
      if (!Number.isFinite(day) || day < 1 || day > last) {
        return NextResponse.json({ error: "Pick a valid day in this month" }, { status: 400 });
      }
      if (!name) {
        return NextResponse.json({ error: "Holiday name is required" }, { status: 400 });
      }
      const date = monthDateKey(parts.year, parts.month, day);
      const existing = await prisma.holiday.findFirst({
        where: { schoolId: session.schoolId, date },
      });
      if (existing) {
        await prisma.holiday.update({
          where: { id: existing.id },
          data: {
            name,
            nameGu: name,
            type: existing.type === "public" ? "public" : "school",
          },
        });
      } else {
        await prisma.holiday.create({
          data: {
            schoolId: session.schoolId,
            date,
            name,
            nameGu: name,
            type: "school",
            academicYear: academicYearFromDate(date),
          },
        });
      }
      saved[date] = name;
      await writeSaved(session.schoolId, session.schoolName ?? undefined, settings, saved);
    } else if (action === "remove") {
      const date = String(body.date || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return NextResponse.json({ error: "Valid date is required" }, { status: 400 });
      }
      const holidayId = String(body.holidayId || "").trim();
      const holiday = holidayId
        ? await prisma.holiday.findFirst({
            where: { id: holidayId, schoolId: session.schoolId },
          })
        : await prisma.holiday.findFirst({
            where: { schoolId: session.schoolId, date },
          });
      if (holiday) {
        if (holiday.type !== "school") {
          return NextResponse.json(
            { error: "Public holidays cannot be removed here" },
            { status: 403 },
          );
        }
        await prisma.holiday.delete({ where: { id: holiday.id } });
      }
      delete saved[date];
      await writeSaved(session.schoolId, session.schoolName ?? undefined, settings, saved);
    } else {
      const incoming = cleanAttendanceDayNotes(body.notes);
      const allowed = new Set<string>();
      for (let day = 1; day <= last; day++) allowed.add(monthDateKey(parts.year, parts.month, day));
      for (const [date, message] of Object.entries(incoming)) {
        if (!allowed.has(date)) continue;
        saved[date] = message;
      }
      await writeSaved(session.schoolId, session.schoolName ?? undefined, settings, saved);
    }

    const holidays = await loadHolidays(session.schoolId, parts.year, parts.month);
    const fresh = await loadSaved(session.schoolId);
    return NextResponse.json({
      ok: true,
      columns: buildMonthDayColumns({
        year: parts.year,
        month: parts.month,
        holidays,
        saved: fresh.saved,
      }),
      daysInMonth: last,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("PUT /api/attendance/day-notes", error);
    return NextResponse.json({ error: "Failed to save day notes" }, { status: 500 });
  }
}
