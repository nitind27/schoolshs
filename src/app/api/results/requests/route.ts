import { NextRequest } from "next/server";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import {
  listStudentRequestsForSchool,
  normalizeRequestStatus,
  updateStudentRequestStatus,
} from "@/lib/student-requests";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

/** GET /api/results/requests — Admin / Supervisor / Clerk / Teacher view of Student Marksheet & Office Requests */
export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk", "teacher"]);
    const sp = request.nextUrl.searchParams;
    const data = await listStudentRequestsForSchool(session.schoolId, {
      status: sp.get("status") || "all",
      kind: sp.get("kind") || "all",
      standard: sp.get("standard") || "all",
      q: sp.get("q") || "",
    });
    return mobileJson(data, undefined, origin);
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("results requests GET:", error);
    return mobileJson({ error: "Failed to load student requests" }, { status: 500 }, origin);
  }
}

/** PATCH /api/results/requests — Approve / Mark Ready / Deliver / Reject a Student Request */
export async function PATCH(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk"]);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const requestId = typeof body.requestId === "string" ? body.requestId.trim() : "";
    if (!requestId) {
      return mobileJson({ error: "requestId required" }, { status: 400 }, origin);
    }

    const status = normalizeRequestStatus(body.status);
    const adminRemark =
      typeof body.adminRemark === "string" ? body.adminRemark : undefined;

    const updated = await updateStudentRequestStatus({
      schoolId: session.schoolId,
      requestId,
      status,
      adminRemark,
      actorName: session.name,
      actorRole: session.role,
    });

    if (!updated) {
      return mobileJson({ error: "Request not found" }, { status: 404 }, origin);
    }

    return mobileJson({ ok: true, request: updated }, undefined, origin);
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("results requests PATCH:", error);
    return mobileJson({ error: "Failed to update request" }, { status: 500 }, origin);
  }
}
