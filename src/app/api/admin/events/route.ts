import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireAuth } from "@/lib/auth";
import {
  clearEventPasses,
  createOrUpdateEvent,
  deleteEvent,
  deleteEventPass,
  generateEventPasses,
  getClassStudentsForEvent,
  getSchoolEventDetail,
  listSchoolEvents,
  updateEventPass,
} from "@/lib/events/event-passes";

const FEATURED_SCHOOL_CODES = ["24261004404", "24261004403", "24261004405"];

async function resolveSchoolId(inputSchoolId?: string | null, inputCode?: string | null) {
  if (inputSchoolId) {
    const s = await prisma.school.findUnique({
      where: { id: inputSchoolId },
      select: { id: true },
    });
    if (s) return s.id;
  }
  if (inputCode) {
    const s = await prisma.school.findUnique({
      where: { code: inputCode.trim().toUpperCase() },
      select: { id: true },
    });
    if (s) return s.id;
  }
  return null;
}

export async function GET(request: NextRequest) {
  try {
    await requireAuth(["super_admin"]);
    const { searchParams } = new URL(request.url);
    const schoolsOnly = searchParams.get("schools") === "1";

    const schools = await prisma.school.findMany({
      where: { isActive: true },
      orderBy: [{ code: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        settings: { select: { schoolName: true, logoPath: true } },
        _count: { select: { classes: true, students: true, schoolEvents: true } },
      },
    });

    const sortedSchools = [...schools].sort((a, b) => {
      const ia = FEATURED_SCHOOL_CODES.indexOf(a.code);
      const ib = FEATURED_SCHOOL_CODES.indexOf(b.code);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.code.localeCompare(b.code);
    });

    if (schoolsOnly) {
      return NextResponse.json({ schools: sortedSchools });
    }

    const schoolId =
      (await resolveSchoolId(
        searchParams.get("schoolId"),
        searchParams.get("schoolCode"),
      )) || sortedSchools[0]?.id;

    if (!schoolId) {
      return NextResponse.json({ schools: sortedSchools, events: [], school: null });
    }

    const id = searchParams.get("id") || "";
    const classId = searchParams.get("classId") || "";
    const date = searchParams.get("date") || undefined;
    const month = searchParams.get("month") || undefined;
    const year = searchParams.get("year") || undefined;

    if (id && classId) {
      const data = await getClassStudentsForEvent(schoolId, id, classId, null);
      return NextResponse.json({ ...data, schools: sortedSchools });
    }

    if (id) {
      const detail = await getSchoolEventDetail(schoolId, id, null);
      if (!detail) {
        return NextResponse.json({ error: "Event not found" }, { status: 404 });
      }
      return NextResponse.json({ ...detail, schools: sortedSchools });
    }

    const list = await listSchoolEvents(schoolId, { date, month, year });
    return NextResponse.json({ ...list, schools: sortedSchools });
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("[api/admin/events GET]", e);
    return NextResponse.json({ error: "Failed to load admin events" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth(["super_admin"]);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const schoolId = await resolveSchoolId(
      body.schoolId ? String(body.schoolId) : null,
      body.schoolCode ? String(body.schoolCode) : null,
    );
    if (!schoolId) {
      return NextResponse.json({ error: "Valid schoolId or schoolCode required" }, { status: 400 });
    }

    const action = String(body.action || "create");

    if (action === "create" || action === "update") {
      const event = await createOrUpdateEvent(schoolId, session.userId, {
        id: action === "update" ? String(body.id || "") : undefined,
        name: String(body.name || ""),
        nameGu: body.nameGu != null ? String(body.nameGu) : null,
        eventDate: String(body.eventDate || ""),
        eventTime: body.eventTime != null ? String(body.eventTime) : null,
        venue: body.venue != null ? String(body.venue) : null,
        defaultPersonsAllowed: Number(body.defaultPersonsAllowed ?? 2),
        passPerPage: Number(body.passPerPage ?? 6),
        theme: body.theme != null ? String(body.theme) : null,
        notes: body.notes != null ? String(body.notes) : null,
      });
      return NextResponse.json({ event });
    }

    if (action === "delete") {
      await deleteEvent(schoolId, String(body.id || ""));
      return NextResponse.json({ success: true });
    }

    if (action === "generate_passes") {
      const eventId = String(body.eventId || body.id || "");
      if (!eventId) {
        return NextResponse.json({ error: "eventId required" }, { status: 400 });
      }
      const result = await generateEventPasses(
        schoolId,
        eventId,
        {
          classId: body.classId ? String(body.classId) : undefined,
          allClasses: Boolean(body.allClasses),
          studentIds: Array.isArray(body.studentIds)
            ? body.studentIds.map(String).filter(Boolean)
            : undefined,
          personsAllowed:
            body.personsAllowed != null ? Number(body.personsAllowed) : undefined,
          updateExistingPersons: body.updateExistingPersons !== false,
        },
        null,
      );
      const detail = await getSchoolEventDetail(schoolId, eventId, null);
      return NextResponse.json({ success: true, ...result, ...detail });
    }

    if (action === "update_pass") {
      const pass = await updateEventPass(
        schoolId,
        String(body.passId || ""),
        Number(body.personsAllowed ?? 2),
      );
      return NextResponse.json({ success: true, pass });
    }

    if (action === "delete_pass") {
      await deleteEventPass(schoolId, String(body.passId || ""));
      return NextResponse.json({ success: true });
    }

    if (action === "clear_passes") {
      const res = await clearEventPasses(
        schoolId,
        String(body.eventId || body.id || ""),
        body.classId ? String(body.classId) : undefined,
      );
      return NextResponse.json({ success: true, ...res });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("[api/admin/events POST]", e);
    return NextResponse.json({ error: "Failed to process admin event request" }, { status: 500 });
  }
}
