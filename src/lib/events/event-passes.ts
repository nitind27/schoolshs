import { prisma } from "@/lib/db";
import { AuthError } from "@/lib/auth";
import { enrolledStudentStatusFilter } from "@/lib/student-list-filters";
import { studentListName } from "@/lib/student-names";
import { compareRollNumbers } from "@/lib/attendance";
import type { Prisma } from "@/generated/prisma/client";

export const VALID_PASS_DENSITIES = [4, 6, 8] as const;
export type PassDensity = (typeof VALID_PASS_DENSITIES)[number];

export const VALID_PASS_THEMES = [
  "royal",
  "emerald",
  "maroon",
  "indigo",
] as const;
export type PassTheme = (typeof VALID_PASS_THEMES)[number];

export function normalizePassPerPage(value: unknown): PassDensity {
  const n = Number(value);
  if (n === 4 || n === 6 || n === 8) return n;
  return 6;
}

export function normalizePersonsAllowed(value: unknown, fallback = 3): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(50, Math.round(n)));
}

export function normalizePassTheme(value: unknown): PassTheme {
  const s = String(value || "").trim().toLowerCase();
  if ((VALID_PASS_THEMES as readonly string[]).includes(s)) {
    return s as PassTheme;
  }
  return "royal";
}

function deriveAcademicYear(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "2026-27";
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  if (m >= 4) return `${y}-${String(y + 1).slice(2)}`;
  return `${y - 1}-${String(y).slice(2)}`;
}

export function formatPassNumber(seq: number): string {
  return `EP-${String(seq).padStart(4, "0")}`;
}

export function parsePassSeq(passNumber: string): number {
  const m = /(\d+)$/.exec(passNumber);
  return m ? parseInt(m[1], 10) || 0 : 0;
}

const GUJARATI_SCHOOL_BRANDS: Record<
  string,
  { trustGu: string; nameGu: string; sectionGu: string }
> = {
  "24261004403": {
    trustGu: "સાર્વજનિક એજ્યુકેશન સોસાયટી સોનગઢ, સંચાલિત",
    nameGu: "સાર્વજનિક હાઈસ્કુલ ફોર્ટ-સોનગઢ",
    sectionGu: "પ્રાથમિક વિભાગ · ફોર્ટ-સોનગઢ, જિ. તાપી",
  },
  "24261004404": {
    trustGu: "સાર્વજનિક એજ્યુકેશન સોસાયટી સોનગઢ, સંચાલિત",
    nameGu: "સાર્વજનિક હાઈસ્કુલ ફોર્ટ-સોનગઢ",
    sectionGu: "ઉચ્ચ પ્રાથમિક વિભાગ · ફોર્ટ-સોનગઢ, જિ. તાપી",
  },
  "24261004405": {
    trustGu: "સાર્વજનિક એજ્યુકેશન સોસાયટી સોનગઢ, સંચાલિત",
    nameGu: "સાર્વજનિક હાઈસ્કુલ, ફોર્ટ-સોનગઢ",
    sectionGu: "માધ્યમિક અને ઉચ્ચતર માધ્યમિક વિભાગ · ફોર્ટ-સોનગઢ, જિ. તાપી",
  },
};

function stripHtmlTags(raw: unknown): string {
  return String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function getSchoolPassBranding(schoolId: string) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: {
      id: true,
      name: true,
      code: true,
      address: true,
      district: true,
      taluka: true,
      city: true,
      pincode: true,
      phone: true,
      udiseCode: true,
      settings: {
        select: {
          schoolName: true,
          schoolAddress: true,
          schoolPhone: true,
          logoPath: true,
          signaturePath: true,
          tagline: true,
          letterheadJson: true,
          idCardPrimaryColor: true,
          idCardAccentColor: true,
        },
      },
    },
  });
  if (!school) return null;

  const baseAddress = (school.settings?.schoolAddress || school.address || "").trim();
  const extraParts = [school.taluka, school.city, school.district, school.pincode]
    .map((x) => (x || "").trim())
    .filter(
      (part) =>
        part &&
        !baseAddress.toLowerCase().includes(part.toLowerCase()),
    );
  const fullAddress = [baseAddress, ...Array.from(new Set(extraParts))]
    .filter(Boolean)
    .join(", ");

  const rawName = (school.settings?.schoolName || school.name || "School").trim();
  const preset = GUJARATI_SCHOOL_BRANDS[school.code];
  const lh =
    school.settings?.letterheadJson &&
    typeof school.settings.letterheadJson === "object" &&
    !Array.isArray(school.settings.letterheadJson)
      ? (school.settings.letterheadJson as Record<string, unknown>)
      : null;
  const lhName = stripHtmlTags(lh?.schoolName);
  const lhTop = stripHtmlTags(lh?.headerTop);
  const lhSection = stripHtmlTags(lh?.centerTitle);
  const hasGu = (v: string) => /[\u0A80-\u0AFF]/.test(v);

  const nameGu =
    preset?.nameGu ||
    (hasGu(rawName) ? rawName : hasGu(lhName) ? lhName : rawName);
  const trustGu =
    preset?.trustGu ||
    (school.settings?.tagline && hasGu(school.settings.tagline)
      ? school.settings.tagline.trim()
      : hasGu(lhTop)
        ? lhTop
        : "સાર્વજનિક એજ્યુકેશન સોસાયટી સોનગઢ, સંચાલિત");
  const sectionGu =
    preset?.sectionGu ||
    (hasGu(lhSection) ? lhSection : fullAddress || null);

  return {
    id: school.id,
    code: school.code,
    name: rawName,
    nameGu,
    trustGu,
    sectionGu,
    address: fullAddress,
    phone: (school.settings?.schoolPhone || school.phone || "").trim() || null,
    udiseCode: school.udiseCode || school.code,
    tagline: school.settings?.tagline || null,
    logoPath: school.settings?.logoPath || null,
    signaturePath: school.settings?.signaturePath || null,
  };
}

export async function listSchoolEvents(
  schoolId: string,
  filters?: { date?: string; month?: string; year?: string },
) {
  const where: Prisma.SchoolEventWhereInput = { schoolId };
  if (filters?.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date)) {
    where.eventDate = filters.date;
  } else if (filters?.month && /^\d{4}-\d{2}$/.test(filters.month)) {
    where.eventDate = { startsWith: filters.month };
  } else if (filters?.year && /^\d{4}$/.test(filters.year)) {
    where.eventDate = { startsWith: filters.year };
  }

  const [events, branding] = await Promise.all([
    prisma.schoolEvent.findMany({
      where,
      orderBy: [{ eventDate: "desc" }, { createdAt: "desc" }],
      include: {
        _count: { select: { passes: true } },
      },
    }),
    getSchoolPassBranding(schoolId),
  ]);

  return { events, school: branding };
}

function passSelect() {
  return {
    id: true,
    createdAt: true,
    eventId: true,
    studentId: true,
    classId: true,
    passNumber: true,
    personsAllowed: true,
    classNameSnapshot: true,
    studentNameSnapshot: true,
    grNumberSnapshot: true,
    rollNumberSnapshot: true,
    issuedDate: true,
    schoolClass: {
      select: { id: true, name: true, standard: true, section: true, stream: true },
    },
    student: {
      select: {
        id: true,
        firstName: true,
        middleName: true,
        surname: true,
        firstNameGu: true,
        middleNameGu: true,
        surnameGu: true,
        fatherName: true,
        fatherNameGu: true,
        grNumber: true,
        rollNumber: true,
        standard: true,
        section: true,
        classId: true,
        photoPath: true,
        schoolClass: {
          select: { id: true, name: true, standard: true, section: true },
        },
      },
    },
  } satisfies Prisma.EventPassSelect;
}

export async function getSchoolEventDetail(
  schoolId: string,
  eventId: string,
  supervisorClassIds: string[] | null = null,
) {
  const passWhere: Prisma.EventPassWhereInput =
    supervisorClassIds !== null
      ? {
          OR: [
            { classId: { in: supervisorClassIds } },
            { student: { classId: { in: supervisorClassIds } } },
          ],
        }
      : {};

  const [event, school, classes] = await Promise.all([
    prisma.schoolEvent.findFirst({
      where: { id: eventId, schoolId },
      include: {
        passes: {
          where: passWhere,
          select: passSelect(),
        },
        _count: { select: { passes: true } },
      },
    }),
    getSchoolPassBranding(schoolId),
    prisma.schoolClass.findMany({
      where: {
        schoolId,
        ...(supervisorClassIds !== null ? { id: { in: supervisorClassIds } } : {}),
      },
      orderBy: [{ standard: "asc" }, { stream: "asc" }, { section: "asc" }],
      select: {
        id: true,
        name: true,
        standard: true,
        section: true,
        stream: true,
        academicYear: true,
        _count: {
          select: {
            students: { where: { status: enrolledStudentStatusFilter() } },
          },
        },
      },
    }),
  ]);

  if (!event) return null;

  // Sort passes cleanly: by class standard/section, then roll number, then pass number
  const sortedPasses = [...event.passes].sort((a, b) => {
    const ca = a.student.schoolClass?.name || a.classNameSnapshot || "";
    const cb = b.student.schoolClass?.name || b.classNameSnapshot || "";
    const cmpClass = ca.localeCompare(cb, undefined, { numeric: true });
    if (cmpClass !== 0) return cmpClass;
    const cmpRoll = compareRollNumbers(
      a.student.rollNumber || a.rollNumberSnapshot || "",
      b.student.rollNumber || b.rollNumberSnapshot || "",
    );
    if (cmpRoll !== 0) return cmpRoll;
    return a.passNumber.localeCompare(b.passNumber);
  });

  return {
    event: {
      ...event,
      passes: sortedPasses,
    },
    school,
    classes,
  };
}

export async function createOrUpdateEvent(
  schoolId: string,
  userId: string | null,
  input: {
    id?: string;
    name: string;
    nameGu?: string | null;
    eventDate: string;
    eventTime?: string | null;
    venue?: string | null;
    defaultPersonsAllowed?: number;
    passPerPage?: number;
    theme?: string | null;
    notes?: string | null;
  },
) {
  const name = String(input.name || "").trim();
  const eventDate = String(input.eventDate || "").trim();
  if (!name) {
    throw new AuthError("Event name is required", 400);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
    throw new AuthError("Valid event date (YYYY-MM-DD) is required", 400);
  }

  const data = {
    name,
    nameGu: String(input.nameGu || "").trim() || null,
    eventDate,
    eventTime: String(input.eventTime || "").trim() || null,
    venue: String(input.venue || "").trim() || null,
    academicYear: deriveAcademicYear(eventDate),
    defaultPersonsAllowed: normalizePersonsAllowed(input.defaultPersonsAllowed, 3),
    passPerPage: normalizePassPerPage(input.passPerPage),
    theme: normalizePassTheme(input.theme),
    notes: String(input.notes || "").trim() || null,
  };

  if (input.id) {
    const existing = await prisma.schoolEvent.findFirst({
      where: { id: input.id, schoolId },
    });
    if (!existing) {
      throw new AuthError("Event not found", 404);
    }
    const updated = await prisma.schoolEvent.update({
      where: { id: existing.id },
      data,
      include: { _count: { select: { passes: true } } },
    });
    // Keep issuedDate synced with updated eventDate if eventDate changed
    if (existing.eventDate !== data.eventDate) {
      await prisma.eventPass.updateMany({
        where: { eventId: existing.id, schoolId },
        data: { issuedDate: data.eventDate },
      });
    }
    return updated;
  }

  return prisma.schoolEvent.create({
    data: {
      schoolId,
      createdById: userId,
      ...data,
    },
    include: { _count: { select: { passes: true } } },
  });
}

export async function deleteEvent(schoolId: string, eventId: string) {
  const existing = await prisma.schoolEvent.findFirst({
    where: { id: eventId, schoolId },
    select: { id: true },
  });
  if (!existing) throw new AuthError("Event not found", 404);
  await prisma.schoolEvent.delete({ where: { id: existing.id } });
}

export async function getClassStudentsForEvent(
  schoolId: string,
  eventId: string,
  classId: string,
  supervisorClassIds: string[] | null = null,
) {
  if (supervisorClassIds !== null && !supervisorClassIds.includes(classId)) {
    throw new AuthError("You can only view classes assigned to you", 403);
  }

  const cls = await prisma.schoolClass.findFirst({
    where: { id: classId, schoolId },
    select: { id: true, name: true, standard: true, section: true },
  });
  if (!cls) throw new AuthError("Class not found", 404);

  const [students, existingPasses] = await Promise.all([
    prisma.student.findMany({
      where: {
        schoolId,
        status: enrolledStudentStatusFilter(),
        OR: [
          { classId },
          { classId: null, standard: cls.standard, section: cls.section },
        ],
      },
      select: {
        id: true,
        firstName: true,
        middleName: true,
        surname: true,
        firstNameGu: true,
        middleNameGu: true,
        surnameGu: true,
        fatherName: true,
        fatherNameGu: true,
        grNumber: true,
        rollNumber: true,
        gender: true,
        classId: true,
        standard: true,
        section: true,
      },
    }),
    prisma.eventPass.findMany({
      where: { eventId, schoolId },
      select: { studentId: true, passNumber: true, personsAllowed: true, id: true },
    }),
  ]);

  const passByStudent = new Map(existingPasses.map((p) => [p.studentId, p]));
  const sorted = [...students].sort((a, b) =>
    compareRollNumbers(a.rollNumber || "", b.rollNumber || ""),
  );

  return {
    schoolClass: cls,
    students: sorted.map((s) => {
      const p = passByStudent.get(s.id);
      return {
        ...s,
        displayName: studentListName(s),
        passId: p?.id || null,
        passNumber: p?.passNumber || null,
        personsAllowed: p?.personsAllowed ?? null,
      };
    }),
  };
}

export async function generateEventPasses(
  schoolId: string,
  eventId: string,
  opts: {
    classId?: string;
    allClasses?: boolean;
    studentIds?: string[];
    personsAllowed?: number;
    updateExistingPersons?: boolean;
  },
  supervisorClassIds: string[] | null = null,
) {
  const event = await prisma.schoolEvent.findFirst({
    where: { id: eventId, schoolId },
  });
  if (!event) throw new AuthError("Event not found", 404);

  const personsAllowed = normalizePersonsAllowed(
    opts.personsAllowed ?? event.defaultPersonsAllowed,
    event.defaultPersonsAllowed,
  );

  const where: Prisma.StudentWhereInput = {
    schoolId,
    status: enrolledStudentStatusFilter(),
  };

  if (Array.isArray(opts.studentIds) && opts.studentIds.length > 0) {
    where.id = { in: opts.studentIds };
    if (supervisorClassIds !== null) {
      where.classId = { in: supervisorClassIds };
    }
  } else if (opts.classId) {
    if (supervisorClassIds !== null && !supervisorClassIds.includes(opts.classId)) {
      throw new AuthError("You can only generate passes for classes assigned to you", 403);
    }
    const cls = await prisma.schoolClass.findFirst({
      where: { id: opts.classId, schoolId },
      select: { id: true, standard: true, section: true },
    });
    if (!cls) throw new AuthError("Class not found", 404);
    where.OR = [
      { classId: cls.id },
      { classId: null, standard: cls.standard, section: cls.section },
    ];
  } else if (opts.allClasses) {
    if (supervisorClassIds !== null) {
      where.classId = { in: supervisorClassIds };
    }
  } else {
    throw new AuthError("Select a class, students, or all classes", 400);
  }

  const students = await prisma.student.findMany({
    where,
    select: {
      id: true,
      firstName: true,
      middleName: true,
      surname: true,
      firstNameGu: true,
      middleNameGu: true,
      surnameGu: true,
      fatherName: true,
      fatherNameGu: true,
      grNumber: true,
      rollNumber: true,
      standard: true,
      section: true,
      classId: true,
      schoolClass: {
        select: { id: true, name: true, standard: true, section: true },
      },
    },
  });

  if (students.length === 0) {
    return { created: 0, updated: 0, totalSelected: 0 };
  }

  const sortedStudents = [...students].sort((a, b) => {
    const ca = a.schoolClass?.name || `${a.standard || ""}-${a.section || ""}`;
    const cb = b.schoolClass?.name || `${b.standard || ""}-${b.section || ""}`;
    const cCmp = ca.localeCompare(cb, undefined, { numeric: true });
    if (cCmp !== 0) return cCmp;
    return compareRollNumbers(a.rollNumber || "", b.rollNumber || "");
  });

  const existingPasses = await prisma.eventPass.findMany({
    where: { eventId, schoolId },
    select: { id: true, studentId: true, passNumber: true },
  });

  const existingByStudent = new Map(existingPasses.map((p) => [p.studentId, p]));
  let nextSeq = existingPasses.reduce(
    (max, p) => Math.max(max, parsePassSeq(p.passNumber)),
    0,
  ) + 1;

  const toCreate: Prisma.EventPassCreateManyInput[] = [];
  const toUpdateIds: string[] = [];

  for (const st of sortedStudents) {
    const existing = existingByStudent.get(st.id);
    const classLabel =
      st.schoolClass?.name ||
      (st.standard ? `${st.standard}${st.section ? `-${st.section}` : ""}` : null);
    const nameSnap = studentListName(st);

    if (existing) {
      toUpdateIds.push(existing.id);
    } else {
      toCreate.push({
        eventId,
        schoolId,
        studentId: st.id,
        classId: st.classId || st.schoolClass?.id || null,
        passNumber: formatPassNumber(nextSeq++),
        personsAllowed,
        classNameSnapshot: classLabel,
        studentNameSnapshot: nameSnap,
        grNumberSnapshot: st.grNumber || null,
        rollNumberSnapshot: st.rollNumber || null,
        issuedDate: event.eventDate,
      });
    }
  }

  if (toCreate.length > 0) {
    await prisma.eventPass.createMany({
      data: toCreate,
      skipDuplicates: true,
    });
  }

  let updated = 0;
  if (toUpdateIds.length > 0 && opts.updateExistingPersons !== false) {
    const res = await prisma.eventPass.updateMany({
      where: { id: { in: toUpdateIds }, schoolId, eventId },
      data: { personsAllowed, issuedDate: event.eventDate },
    });
    updated = res.count;
  }

  return {
    created: toCreate.length,
    updated,
    totalSelected: sortedStudents.length,
  };
}

export async function updateEventPass(
  schoolId: string,
  passId: string,
  personsAllowed: number,
) {
  const existing = await prisma.eventPass.findFirst({
    where: { id: passId, schoolId },
    select: { id: true },
  });
  if (!existing) throw new AuthError("Pass not found", 404);
  return prisma.eventPass.update({
    where: { id: existing.id },
    data: { personsAllowed: normalizePersonsAllowed(personsAllowed, 3) },
    select: passSelect(),
  });
}

export async function deleteEventPass(schoolId: string, passId: string) {
  const existing = await prisma.eventPass.findFirst({
    where: { id: passId, schoolId },
    select: { id: true },
  });
  if (!existing) throw new AuthError("Pass not found", 404);
  await prisma.eventPass.delete({ where: { id: existing.id } });
}

export async function clearEventPasses(
  schoolId: string,
  eventId: string,
  classId?: string,
) {
  const event = await prisma.schoolEvent.findFirst({
    where: { id: eventId, schoolId },
    select: { id: true },
  });
  if (!event) throw new AuthError("Event not found", 404);

  const where: Prisma.EventPassWhereInput = { eventId, schoolId };
  if (classId) where.classId = classId;
  const res = await prisma.eventPass.deleteMany({ where });
  return { deleted: res.count };
}
