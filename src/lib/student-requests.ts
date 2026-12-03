import "server-only";

import { prisma } from "@/lib/db";
import { createNotification, notifySchoolRoles } from "@/lib/notifications";
import { studentFullNameEn, studentFullNameGu } from "@/lib/student-names";
import { formatSchoolDateTime } from "@/lib/school-timezone";

export const STUDENT_REQUEST_KINDS = [
  "marksheet_print",
  "bonafide",
  "lc_inquiry",
  "profile_correction",
  "other",
] as const;

export type StudentRequestKind = (typeof STUDENT_REQUEST_KINDS)[number];

export const STUDENT_REQUEST_STATUSES = [
  "pending",
  "approved",
  "ready",
  "delivered",
  "rejected",
] as const;

export type StudentRequestStatus = (typeof STUDENT_REQUEST_STATUSES)[number];

export const REQUEST_KIND_META: Record<
  StudentRequestKind,
  { labelGu: string; labelEn: string }
> = {
  marksheet_print: {
    labelGu: "અસલ પ્રિન્ટ માર્કશીટ વિનંતી",
    labelEn: "Printed Marksheet Request",
  },
  bonafide: {
    labelGu: "બોનાફાઈડ પ્રમાણપત્ર વિનંતી",
    labelEn: "Bonafide Certificate",
  },
  lc_inquiry: {
    labelGu: "શાળા છોડ્યાનું પ્રમાણપત્ર (LC) પૂછપરછ",
    labelEn: "Leaving Certificate (LC)",
  },
  profile_correction: {
    labelGu: "નામ / GR / જન્મ તારીખ સુધારા વિનંતી",
    labelEn: "Record Correction",
  },
  other: {
    labelGu: "અન્ય શાળા ઓફિસ વિનંતી",
    labelEn: "Other Office Request",
  },
};

export const REQUEST_STATUS_META: Record<
  StudentRequestStatus,
  { labelGu: string; labelEn: string }
> = {
  pending: { labelGu: "બાકી (Pending)", labelEn: "Pending" },
  approved: { labelGu: "મંજૂર (Approved)", labelEn: "Approved" },
  ready: { labelGu: "તૈયાર છે - ઓફિસેથી મેળવો", labelEn: "Ready to Collect" },
  delivered: { labelGu: "આપી દીધી / પૂર્ણ", labelEn: "Delivered" },
  rejected: { labelGu: "નામંજૂર / અસ્વીકાર", labelEn: "Rejected" },
};

export type StudentRequestMeta = {
  kind: StudentRequestKind;
  studentId: string;
  studentUserId: string;
  studentNameEn: string;
  studentNameGu: string;
  grNumber: string;
  standard: string;
  section: string;
  rollNumber: string;
  mobileNumber: string;
  examId?: string | null;
  examName?: string | null;
  academicYear?: string | null;
  termKey?: string | null;
  reason?: string | null;
  status: StudentRequestStatus;
  adminRemark?: string | null;
  handledByName?: string | null;
  handledByRole?: string | null;
  handledAt?: string | null;
};

export type StudentRequestRecord = {
  id: string;
  title: string;
  body: string;
  kind: StudentRequestKind;
  kindLabelGu: string;
  kindLabelEn: string;
  status: StudentRequestStatus;
  statusLabelGu: string;
  statusLabelEn: string;
  studentId: string;
  studentUserId: string;
  studentNameEn: string;
  studentNameGu: string;
  grNumber: string;
  standard: string;
  section: string;
  rollNumber: string;
  mobileNumber: string;
  examId: string | null;
  examName: string | null;
  academicYear: string | null;
  termKey: string | null;
  reason: string | null;
  adminRemark: string | null;
  handledByName: string | null;
  handledAt: string | null;
  handledAtDisplay: string | null;
  createdAt: string;
  createdAtDisplay: string;
  updatedAt: string;
};

export function normalizeRequestKind(value: unknown): StudentRequestKind {
  if (typeof value === "string" && STUDENT_REQUEST_KINDS.includes(value as StudentRequestKind)) {
    return value as StudentRequestKind;
  }
  return "marksheet_print";
}

export function normalizeRequestStatus(value: unknown): StudentRequestStatus {
  if (
    typeof value === "string" &&
    STUDENT_REQUEST_STATUSES.includes(value as StudentRequestStatus)
  ) {
    return value as StudentRequestStatus;
  }
  return "pending";
}

export function parseStudentRequestRow(row: {
  id: string;
  title: string;
  body: string | null;
  metaJson: string | null;
  createdAt: Date;
  updatedAt: Date;
}): StudentRequestRecord | null {
  if (!row.metaJson) return null;
  try {
    const parsed = JSON.parse(row.metaJson) as Partial<StudentRequestMeta>;
    if (!parsed || typeof parsed !== "object" || !parsed.studentId) return null;
    const kind = normalizeRequestKind(parsed.kind);
    const status = normalizeRequestStatus(parsed.status);
    return {
      id: row.id,
      title: row.title,
      body: row.body || "",
      kind,
      kindLabelGu: REQUEST_KIND_META[kind].labelGu,
      kindLabelEn: REQUEST_KIND_META[kind].labelEn,
      status,
      statusLabelGu: REQUEST_STATUS_META[status].labelGu,
      statusLabelEn: REQUEST_STATUS_META[status].labelEn,
      studentId: String(parsed.studentId),
      studentUserId: String(parsed.studentUserId || ""),
      studentNameEn: String(parsed.studentNameEn || ""),
      studentNameGu: String(parsed.studentNameGu || ""),
      grNumber: String(parsed.grNumber || ""),
      standard: String(parsed.standard || ""),
      section: String(parsed.section || ""),
      rollNumber: String(parsed.rollNumber || ""),
      mobileNumber: String(parsed.mobileNumber || ""),
      examId: parsed.examId ? String(parsed.examId) : null,
      examName: parsed.examName ? String(parsed.examName) : null,
      academicYear: parsed.academicYear ? String(parsed.academicYear) : null,
      termKey: parsed.termKey ? String(parsed.termKey) : null,
      reason: parsed.reason ? String(parsed.reason) : null,
      adminRemark: parsed.adminRemark ? String(parsed.adminRemark) : null,
      handledByName: parsed.handledByName ? String(parsed.handledByName) : null,
      handledAt: parsed.handledAt ? String(parsed.handledAt) : null,
      handledAtDisplay: parsed.handledAt
        ? formatSchoolDateTime(new Date(String(parsed.handledAt)))
        : null,
      createdAt: row.createdAt.toISOString(),
      createdAtDisplay: formatSchoolDateTime(row.createdAt),
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch {
    return null;
  }
}

export function summarizeRequestCounts(items: StudentRequestRecord[]) {
  const counts = {
    total: items.length,
    pending: 0,
    approved: 0,
    ready: 0,
    delivered: 0,
    rejected: 0,
  };
  for (const item of items) {
    counts[item.status] += 1;
  }
  return counts;
}

export async function listStudentRequestsForStudent(
  schoolId: string,
  userId: string,
): Promise<StudentRequestRecord[]> {
  const rows = await prisma.notification.findMany({
    where: {
      schoolId,
      userId,
      type: "student_request",
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      title: true,
      body: true,
      metaJson: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const out: StudentRequestRecord[] = [];
  for (const r of rows) {
    const parsed = parseStudentRequestRow(r);
    if (parsed) out.push(parsed);
  }
  return out;
}

export async function listStudentRequestsForSchool(
  schoolId: string,
  filters?: {
    status?: string;
    kind?: string;
    standard?: string;
    q?: string;
  },
) {
  const rows = await prisma.notification.findMany({
    where: {
      schoolId,
      type: "student_request",
    },
    orderBy: { createdAt: "desc" },
    take: 300,
    select: {
      id: true,
      title: true,
      body: true,
      metaJson: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const all: StudentRequestRecord[] = [];
  for (const r of rows) {
    const parsed = parseStudentRequestRow(r);
    if (parsed) all.push(parsed);
  }

  const counts = summarizeRequestCounts(all);
  const statusFilter = (filters?.status || "all").toLowerCase();
  const kindFilter = (filters?.kind || "all").toLowerCase();
  const stdFilter = (filters?.standard || "all").trim();
  const q = (filters?.q || "").trim().toLowerCase();

  const filtered = all.filter((item) => {
    if (statusFilter !== "all" && item.status !== statusFilter) return false;
    if (kindFilter !== "all" && item.kind !== kindFilter) return false;
    if (stdFilter && stdFilter !== "all" && item.standard !== stdFilter) return false;
    if (q) {
      const hay = [
        item.studentNameEn,
        item.studentNameGu,
        item.grNumber,
        item.examName || "",
        item.reason || "",
        item.standard,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return { requests: filtered, counts };
}

export async function createStudentServiceRequest(opts: {
  schoolId: string;
  userId: string;
  studentId: string;
  kind: StudentRequestKind;
  examId?: string | null;
  examName?: string | null;
  academicYear?: string | null;
  termKey?: string | null;
  reason?: string | null;
}): Promise<{ item: StudentRequestRecord; alreadyExists: boolean }> {
  const student = await prisma.student.findFirst({
    where: { id: opts.studentId, schoolId: opts.schoolId },
    select: {
      id: true,
      firstName: true,
      middleName: true,
      surname: true,
      firstNameGu: true,
      middleNameGu: true,
      surnameGu: true,
      grNumber: true,
      standard: true,
      section: true,
      rollNumber: true,
      mobileNumber: true,
    },
  });

  if (!student) {
    throw new Error("Student record not found");
  }

  const existingList = await listStudentRequestsForStudent(opts.schoolId, opts.userId);
  if (opts.kind === "marksheet_print" && opts.examId) {
    const duplicate = existingList.find(
      (r) =>
        r.kind === "marksheet_print" &&
        r.examId === opts.examId &&
        (r.status === "pending" || r.status === "approved" || r.status === "ready"),
    );
    if (duplicate) {
      return { item: duplicate, alreadyExists: true };
    }
  }

  let resolvedExamName = opts.examName?.trim() || null;
  let resolvedAcademicYear = opts.academicYear?.trim() || null;
  if (opts.examId && !resolvedExamName) {
    const ex = await prisma.exam.findFirst({
      where: { id: opts.examId, schoolId: opts.schoolId },
      select: { name: true, academicYear: true },
    });
    if (ex) {
      resolvedExamName = ex.name;
      resolvedAcademicYear = resolvedAcademicYear || ex.academicYear;
    }
  }

  const studentNameEn = studentFullNameEn(student);
  const studentNameGu = studentFullNameGu(student);
  const kindMeta = REQUEST_KIND_META[opts.kind];
  const title =
    opts.kind === "marksheet_print" && resolvedExamName
      ? `${kindMeta.labelGu} — ${resolvedExamName}`
      : kindMeta.labelGu;
  const reasonClean = opts.reason?.trim() || null;
  const body =
    reasonClean ||
    `${studentNameGu || studentNameEn} (ધોરણ ${student.standard}-${student.section || ""}, GR: ${student.grNumber || "—"}) તરફથી વિનંતી`;

  const meta: StudentRequestMeta = {
    kind: opts.kind,
    studentId: student.id,
    studentUserId: opts.userId,
    studentNameEn,
    studentNameGu,
    grNumber: student.grNumber || "",
    standard: student.standard || "",
    section: student.section || "",
    rollNumber: student.rollNumber || "",
    mobileNumber: student.mobileNumber || "",
    examId: opts.examId || null,
    examName: resolvedExamName,
    academicYear: resolvedAcademicYear,
    termKey: opts.termKey || null,
    reason: reasonClean,
    status: "pending",
    adminRemark: null,
    handledByName: null,
    handledByRole: null,
    handledAt: null,
  };

  const created = await prisma.notification.create({
    data: {
      schoolId: opts.schoolId,
      userId: opts.userId,
      type: "student_request",
      title,
      body,
      href: "/student/requests",
      metaJson: JSON.stringify(meta),
      readAt: new Date(),
    },
    select: {
      id: true,
      title: true,
      body: true,
      metaJson: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  // Notify school admin / supervisor / clerk so the request shows up in bell + /results/requests
  try {
    await notifySchoolRoles({
      schoolId: opts.schoolId,
      roles: ["school_admin", "supervisor", "clerk"],
      type: "system",
      title: `વિદ્યાર્થી વિનંતી: ${kindMeta.labelGu}`,
      body: `${studentNameGu || studentNameEn} (ધો. ${student.standard}-${student.section || ""}, GR: ${student.grNumber || "—"}${resolvedExamName ? ` · ${resolvedExamName}` : ""})`,
      href: "/results/requests",
      meta: {
        kind: "student_service_request_alert",
        requestId: created.id,
        requestKind: opts.kind,
        studentId: student.id,
        examId: opts.examId || null,
      },
    });
  } catch (err) {
    console.error("[student-request notify staff]", err);
  }

  const parsed = parseStudentRequestRow(created);
  if (!parsed) throw new Error("Failed to parse created request");
  return { item: parsed, alreadyExists: false };
}

export async function updateStudentRequestStatus(opts: {
  schoolId: string;
  requestId: string;
  status: StudentRequestStatus;
  adminRemark?: string | null;
  actorName: string;
  actorRole: string;
}): Promise<StudentRequestRecord | null> {
  const row = await prisma.notification.findFirst({
    where: {
      id: opts.requestId,
      schoolId: opts.schoolId,
      type: "student_request",
    },
    select: {
      id: true,
      userId: true,
      title: true,
      body: true,
      metaJson: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!row || !row.metaJson) return null;

  let parsedMeta: StudentRequestMeta;
  try {
    parsedMeta = JSON.parse(row.metaJson) as StudentRequestMeta;
  } catch {
    return null;
  }

  const nowIso = new Date().toISOString();
  const nextRemark =
    opts.adminRemark !== undefined
      ? opts.adminRemark?.trim() || null
      : parsedMeta.adminRemark ?? null;

  const updatedMeta: StudentRequestMeta = {
    ...parsedMeta,
    status: opts.status,
    adminRemark: nextRemark,
    handledByName: opts.actorName,
    handledByRole: opts.actorRole,
    handledAt: nowIso,
  };

  const updatedRow = await prisma.notification.update({
    where: { id: row.id },
    data: {
      metaJson: JSON.stringify(updatedMeta),
    },
    select: {
      id: true,
      title: true,
      body: true,
      metaJson: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const statusMeta = REQUEST_STATUS_META[opts.status];
  try {
    await createNotification({
      userId: row.userId,
      schoolId: opts.schoolId,
      type: "result",
      title: `વિનંતી અપડેટ: ${statusMeta.labelGu}`,
      body: `${row.title}${nextRemark ? ` — ઓફિસ નોંધ: ${nextRemark}` : ""}`,
      href: "/student/requests",
      meta: {
        kind: "student_request_status_update",
        requestId: row.id,
        status: opts.status,
      },
    });
  } catch (err) {
    console.error("[student-request notify student]", err);
  }

  return parseStudentRequestRow(updatedRow);
}
