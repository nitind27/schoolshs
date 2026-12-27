import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { requireSchoolFeature } from "@/lib/school-feature-access";
import { studentFullName } from "@/lib/certificates/date-to-words";
import { studentFullNameGu, type StudentNameLike } from "@/lib/student-names";
import { buildAttendanceRows, toClassRegisterRows } from "@/lib/attendance";
import { buildMonthDayColumns, cleanAttendanceDayNotes } from "@/lib/attendance-day-columns";
import { assertTeacherAttendanceAccess } from "@/lib/teacher-attendance";
import { mapStudentToGrRow } from "@/lib/certificates/general-register";
import type {
  MonthlyPatrakData,
  PatrakRowKey,
  ScholarshipReportRow,
  AdmissionReportRow,
  LeaverReportRow,
} from "@/lib/certificates/types";
import {
  emptyPatrakClassification,
  emptyPatrakMovementRow,
  isSongadhHsPatrak,
  PATRAK_TYPE_ROWS,
} from "@/lib/certificates/types";
import { communityCasteKind } from "@/lib/certificates/lc-bilingual";
import { formatDateDMYSlash } from "@/lib/certificates/gujarati-date";

function countByGender(students: { gender: string }[]) {
  const boys = students.filter((s) => s.gender === "Male").length;
  const girls = students.length - boys;
  return { boys, girls };
}

const MINORITY_RELIGIONS = new Set(["MUSLIM", "CHRISTIAN", "SIKH", "PUNJABI", "JAIN", "PARSI", "BUDDHIST"]);

function normCategory(category: string | null | undefined): string {
  return String(category || "").toUpperCase().replace(/[\s._\-/]/g, "");
}

function categoryToPatrakRow(
  category: string,
  religion: string,
  hs1112 = false,
): PatrakRowKey {
  const c = normCategory(category);
  if (c === "SC") return "govtSc";
  if (c === "ST") return "govtSt";
  if (c === "EWS") return "baxiEconomic";
  if (c === "OBC" || c === "SEBC" || c === "BC" || c === "BAXI" || c === "BAKSHI") {
    return "baxiSocial";
  }
  // 405 Std 11–12: fold NT/DNT/minority into General; OPEN → આખી ફી આપનાર
  if (hs1112) {
    if (c === "OPEN" || c === "GENERAL" || c === "GEN" || !c) {
      return MINORITY_RELIGIONS.has(religion.toUpperCase()) ? "other" : "fullFee";
    }
    if (
      c === "DNT" ||
      c === "VJ" ||
      c === "NTDNT" ||
      c === "NT" ||
      c === "NOMADIC" ||
      c === "MINORITY"
    ) {
      return "other";
    }
    return "other";
  }
  if (c === "DNT" || c === "VJ") return "denotifiedTribe";
  if (c === "NTDNT" || c === "NT" || c === "NOMADIC") return "nomadicTribe";
  if (c === "MINORITY") return "minorityReligious";
  if (c === "OPEN" || c === "GENERAL" || c === "GEN" || !c) {
    return MINORITY_RELIGIONS.has(religion.toUpperCase()) ? "minorityReligious" : "fullFee";
  }
  return "other";
}

type PatrakCasteGroup = "ujaniyat" | "madhyam" | "pachhat";

function categoryToCasteGroup(category: string): PatrakCasteGroup {
  const c = normCategory(category);
  if (c === "SC" || c === "ST") return "pachhat";
  if (["OBC", "SEBC", "BC", "NTDNT", "NT", "DNT", "VJ", "NOMADIC", "MINORITY"].includes(c)) return "madhyam";
  return "ujaniyat";
}

function isMuslimStudent(student: { religion?: string | null; caste?: string | null }) {
  return communityCasteKind(student.caste) != null || String(student.religion || "").toUpperCase() === "MUSLIM";
}

function buildPatrak(
  students: { gender: string; category: string; religion: string; caste?: string | null }[],
  meta: { month: string; year: string; standard: string; section: string; classTeacher: string },
  opts?: { schoolCode?: string | null },
): MonthlyPatrakData {
  const hs1112 = isSongadhHsPatrak(meta.standard, opts?.schoolCode);
  const total = countByGender(students);
  const movement = Object.fromEntries(
    PATRAK_TYPE_ROWS.map((r) => [r.key, emptyPatrakMovementRow()]),
  ) as MonthlyPatrakData["movement"];

  for (const s of students) {
    const key = categoryToPatrakRow(s.category, s.religion || "", hs1112);
    if (s.gender === "Male") {
      movement[key].opening.boys++;
      movement[key].closing.boys++;
    } else {
      movement[key].opening.girls++;
      movement[key].closing.girls++;
    }
  }
  movement.total.opening = { ...total };
  movement.total.closing = { ...total };

  const cls = emptyPatrakClassification();
  // "બીજા" columns take the listed non-Hindu religions; everyone else is grouped by category.
  for (const s of students) {
    const rel = String(s.religion || "").toUpperCase();
    if (isMuslimStudent(s)) cls.other.muslim++;
    else if (rel === "SIKH" || rel === "PUNJABI") cls.other.sikh++;
    else if (rel === "PARSI") cls.other.parsi++;
    else if (rel === "CHRISTIAN") cls.other.christian++;
    else if (rel === "JAIN") cls.other.jain++;
    else cls[categoryToCasteGroup(s.category)]++;
  }
  cls.groupTotal = cls.ujaniyat + cls.madhyam + cls.pachhat;
  cls.other.total = cls.other.jain + cls.other.parsi + cls.other.muslim + cls.other.sikh + cls.other.christian;
  cls.grandTotal = cls.groupTotal + cls.other.total;

  return { ...meta, movement, classification: cls };
}

function studentNameGu(
  s: StudentNameLike & { firstName: string; middleName?: string | null; surname: string },
): string {
  return studentFullNameGu(s) || studentFullName(s);
}

function buildScholarshipRows(
  students: { grNumber?: string | null; scholarshipScheme?: string | null; standard?: string | null; section?: string | null; firstName: string; middleName?: string | null; surname: string }[],
): ScholarshipReportRow[] {
  return students
    .filter((s) => s.scholarshipScheme && s.scholarshipScheme !== "None")
    .map((s) => ({
      grNumber: s.grNumber || "",
      name: studentNameGu(s),
      waiverType: s.scholarshipScheme!,
      standard: `${s.standard || ""}-${s.section || ""}`,
      conduct: "સારી",
      presentDays: "",
    }));
}

function buildAdmissionRows(
  students: { grNumber?: string | null; admissionStatus?: string | null; verifiedAt?: Date | null; firstName: string; middleName?: string | null; surname: string }[],
): AdmissionReportRow[] {
  return students
    .filter((s) => s.admissionStatus === "verified")
    .slice(0, 8)
    .map((s, i) => ({
      serial: i + 1,
      grNumber: s.grNumber || "",
      name: studentNameGu(s),
      admissionDate: s.verifiedAt ? new Date(s.verifiedAt).toLocaleDateString("en-GB") : "",
      note: "",
    }));
}

function buildLeaverRows(): LeaverReportRow[] {
  return [];
}

function buildClassRegisterFromAttendance(
  students: {
    id: string;
    grNumber?: string | null;
    caste?: string | null;
    religion?: string | null;
    category?: string | null;
    dateOfBirth: string;
    firstName: string;
    middleName?: string | null;
    surname: string;
    rollNumber?: string | null;
  }[],
  saved: Map<string, {
    daysJson: string;
    monthTotal: number;
    prevTotal: number;
    cumulative: number;
    schoolFee?: string | null;
    termFee?: string | null;
    admissionFee?: string | null;
    otherFee?: string | null;
    note?: string | null;
  }>
) {
  return toClassRegisterRows(buildAttendanceRows(students, saved));
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSchoolAuth();
    await requireSchoolFeature(session.schoolId, "certificates");
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") || "students";
    const classId = searchParams.get("classId");
    const standard = searchParams.get("standard");
    const section = searchParams.get("section");
    const studentId = searchParams.get("studentId");
    const month = searchParams.get("month") || String(new Date().getMonth() + 1);
    const year = searchParams.get("year") || String(new Date().getFullYear());

    if (session.role === "teacher" && type !== "class-register") {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const where: Record<string, unknown> = {
      schoolId: session.schoolId,
      ...(type === "patrak" && !studentId
        ? { OR: [{ status: { not: "archived" } }, { deactivateRollMode: "blank" }] }
        : { status: { not: "archived" } }),
    };
    // Single-student mode: ignore class filters so analysis / deep-links never miss the student
    if (studentId) {
      where.id = studentId;
    } else if (classId) {
      // Class is the list. Extra standard/section filters drop students whose
      // own section text does not match the class, so the patrak loads empty.
      where.classId = classId;
    } else {
      if (standard) where.standard = standard;
      if (section) where.section = section;
    }

    const students = await prisma.student.findMany({
      where,
      orderBy: [{ rollNumber: "asc" }, { grNumber: "asc" }, { firstName: "asc" }],
      include: { schoolClass: { select: { name: true, standard: true, section: true } } },
    });

    const std = standard || students[0]?.standard || students[0]?.schoolClass?.standard || "";
    const sec = section || students[0]?.section || students[0]?.schoolClass?.section || "";

    if (type === "patrak") {
      const monthNum = parseInt(month, 10);
      const yearNum = parseInt(year, 10);
      const studentIds = students.map((s) => s.id);
      const records = studentIds.length
        ? await prisma.studentAttendanceMonth.findMany({
            where: { schoolId: session.schoolId, studentId: { in: studentIds }, month: monthNum, year: yearNum },
          })
        : [];
      const saved = new Map(records.map((r) => [r.studentId, r]));
      const counted = students.filter((s) => s.status !== "archived");
      const registerStudents = students.map((s) => ({
        ...s,
        attendanceBlank: s.status === "archived",
      }));
      const monthNumSafe = Number.isFinite(monthNum) ? monthNum : new Date().getMonth() + 1;
      const yearNumSafe = Number.isFinite(yearNum) ? yearNum : new Date().getFullYear();
      const monthKey = `${yearNumSafe}-${String(monthNumSafe).padStart(2, "0")}`;
      const [holidays, settings] = await Promise.all([
        prisma.holiday.findMany({
          where: {
            schoolId: session.schoolId,
            date: { gte: `${monthKey}-01`, lte: `${monthKey}-31` },
            type: { in: ["public", "school"] },
          },
          select: { date: true, name: true, nameGu: true },
        }),
        prisma.schoolSettings.findFirst({
          where: { schoolId: session.schoolId },
          select: { attendanceDayNotesJson: true },
        }),
      ]);
      const dayColumns = buildMonthDayColumns({
        year: yearNumSafe,
        month: monthNumSafe,
        holidays,
        saved: cleanAttendanceDayNotes(settings?.attendanceDayNotesJson),
      });
      const schoolRow = await prisma.school.findUnique({
        where: { id: session.schoolId },
        select: { code: true, udiseCode: true },
      });
      const schoolCode = (schoolRow?.code || schoolRow?.udiseCode || "").trim();
      return NextResponse.json({
        patrak: buildPatrak(
          counted,
          { month, year, standard: std, section: sec, classTeacher: "" },
          { schoolCode },
        ),
        schoolCode,
        registerRows: buildClassRegisterFromAttendance(registerStudents, saved),
        dayColumns,
        scholarship: buildScholarshipRows(counted),
        admissions: buildAdmissionRows(counted),
        leavers: buildLeaverRows(),
      });
    }

    if (type === "general-register") {
      const school = await prisma.school.findUnique({
        where: { id: session.schoolId },
        select: { udiseCode: true },
      });
      const grRows = students.map((s, i) => mapStudentToGrRow(s, i + 1, school?.udiseCode));
      const settings = await prisma.schoolSettings.findFirst({ where: { schoolId: session.schoolId } });
      return NextResponse.json({
        rows: grRows,
        schoolName: settings?.schoolName || session.schoolName,
        academicYear: searchParams.get("academicYear") || students[0]?.financialYear || "",
        standard: std,
        section: sec,
      });
    }

    if (type === "class-register") {
      await assertTeacherAttendanceAccess(session, classId);
      const monthNum = parseInt(month, 10);
      const yearNum = parseInt(year, 10);
      const studentIds = students.map((s) => s.id);
      const records = studentIds.length
        ? await prisma.studentAttendanceMonth.findMany({
            where: { schoolId: session.schoolId, studentId: { in: studentIds }, month: monthNum, year: yearNum },
          })
        : [];
      const saved = new Map(records.map((r) => [r.studentId, r]));
      return NextResponse.json({
        rows: buildClassRegisterFromAttendance(students, saved),
        month,
        standard: std,
        section: sec,
      });
    }

    if (type === "monthly-reports") {
      return NextResponse.json({
        scholarship: buildScholarshipRows(students),
        admissions: buildAdmissionRows(students),
        leavers: buildLeaverRows(),
        month,
        year,
      });
    }

    const serialBase = `${year.slice(-2)}${month.padStart(2, "0")}`;
    const grRows = students.length
      ? await prisma.generalRegisterEntry.findMany({
          where: {
            schoolId: session.schoolId,
            OR: [
              { studentId: { in: students.map((s) => s.id) } },
              {
                grNumber: {
                  in: students
                    .map((s) => s.grNumber?.trim())
                    .filter((g): g is string => Boolean(g)),
                },
              },
            ],
          },
          orderBy: { updatedAt: "desc" },
          select: { studentId: true, grNumber: true, admissionDate: true },
        })
      : [];
    const grAdmBySid = new Map<string, string>();
    const grAdmByGr = new Map<string, string>();
    for (const g of grRows) {
      const adm = formatDateDMYSlash(g.admissionDate);
      if (!adm) continue;
      if (g.studentId && !grAdmBySid.has(g.studentId)) grAdmBySid.set(g.studentId, adm);
      if (g.grNumber && !grAdmByGr.has(g.grNumber)) grAdmByGr.set(g.grNumber, adm);
    }

    const enrichedStudents = students.map((s) => ({
      ...s,
      grAdmissionDate:
        grAdmBySid.get(s.id) ||
        (s.grNumber ? grAdmByGr.get(s.grNumber.trim()) : undefined) ||
        formatDateDMYSlash(s.startDate) ||
        "",
    }));

    return NextResponse.json({
      students: enrichedStudents,
      serialNo: `BC/${serialBase}/${(students[0]?.grNumber || "001").toString().padStart(3, "0")}`,
      lcSerialNo: `LC/${serialBase}/${(students[0]?.grNumber || "001").toString().padStart(3, "0")}`,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return NextResponse.json({ error: "Failed to load certificate data" }, { status: 500 });
  }
}
