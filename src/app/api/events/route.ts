import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { requireSchoolFeature } from "@/lib/school-feature-access";
import { getSupervisorClassIds } from "@/lib/supervisor-scope";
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

export async function GET(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk"]);
    await requireSchoolFeature(session.schoolId, "activities");

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id") || "";
    const classId = searchParams.get("classId") || "";
    const date = searchParams.get("date") || undefined;
    const month = searchParams.get("month") || undefined;
    const year = searchParams.get("year") || undefined;

    const supervisorClassIds = await getSupervisorClassIds(session);

    if (id && classId) {
      const data = await getClassStudentsForEvent(
        session.schoolId,
        id,
        classId,
        supervisorClassIds,
      );
      return NextResponse.json(data);
    }

    if (id) {
      const detail = await getSchoolEventDetail(
        session.schoolId,
        id,
        supervisorClassIds,
      );
      if (!detail) {
        return NextResponse.json({ error: "Event not found" }, { status: 404 });
      }
      return NextResponse.json(detail);
    }

    const list = await listSchoolEvents(session.schoolId, { date, month, year });
    return NextResponse.json(list);
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("[api/events GET]", e);
    return NextResponse.json({ error: "Failed to load events" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk"]);
    await requireSchoolFeature(session.schoolId, "activities");
    const supervisorClassIds = await getSupervisorClassIds(session);

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "create");

    if (action === "create" || action === "update") {
      const event = await createOrUpdateEvent(session.schoolId, session.userId, {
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
      await deleteEvent(session.schoolId, String(body.id || ""));
      return NextResponse.json({ success: true });
    }

    if (action === "generate_passes") {
      const eventId = String(body.eventId || body.id || "");
      if (!eventId) {
        return NextResponse.json({ error: "eventId required" }, { status: 400 });
      }
      const result = await generateEventPasses(
        session.schoolId,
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
        supervisorClassIds,
      );
      const detail = await getSchoolEventDetail(
        session.schoolId,
        eventId,
        supervisorClassIds,
      );
      return NextResponse.json({ success: true, ...result, ...detail });
    }

    if (action === "update_pass") {
      const pass = await updateEventPass(
        session.schoolId,
        String(body.passId || ""),
        Number(body.personsAllowed ?? 2),
      );
      return NextResponse.json({ success: true, pass });
    }

    if (action === "delete_pass") {
      await deleteEventPass(session.schoolId, String(body.passId || ""));
      return NextResponse.json({ success: true });
    }

    if (action === "clear_passes") {
      const res = await clearEventPasses(
        session.schoolId,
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
    console.error("[api/events POST]", e);
    return NextResponse.json({ error: "Failed to process event request" }, { status: 500 });
  }
}
