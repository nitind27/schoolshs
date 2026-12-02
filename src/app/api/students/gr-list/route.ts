import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { enrolledStudentStatusFilter } from "@/lib/student-list-filters";
import {
  studentFullNameEn,
  studentFullNameGu,
  studentListName,
  type StudentNameLike,
} from "@/lib/student-names";

function resolveBilingualNames(s: StudentNameLike): {
  name: string;
  nameGu: string;
  nameEn: string;
} {
  const nameGu = studentFullNameGu(s).trim();
  const nameEn = studentFullNameEn(s).trim();
  const name = studentListName(s) || nameGu || nameEn || "—";
  return {
    name,
    nameGu: nameGu || (name !== "—" ? name : ""),
    nameEn,
  };
}

function sortGr(a: string, b: string) {
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

function classLabel(parts: {
  standard?: string | null;
  section?: string | null;
  className?: string | null;
}) {
  const std = String(parts.standard || "").trim();
  const sec = String(parts.section || "").trim();
  if (std && sec) return `${std}-${sec}`;
  if (std) return std;
  const name = String(parts.className || "").trim();
  return name || "";
}

type Row = {
  grNumber: string;
  studentId: string | null;
  name: string;
  nameGu: string;
  nameEn: string;
  source: "student" | "gr_entry" | "both";
  status?: string | null;
  standard: string | null;
  section: string | null;
  className: string | null;
  classLabel: string;
};

const STUDENT_NAME_SELECT = {
  id: true,
  grNumber: true,
  firstName: true,
  middleName: true,
  surname: true,
  firstNameGu: true,
  middleNameGu: true,
  surnameGu: true,
  fatherName: true,
  fatherNameGu: true,
  aadhaarNameGu: true,
  status: true,
  standard: true,
  section: true,
} as const;

/** List GR / admission numbers for a class, or for a whole academic year. */
export async function GET(request: NextRequest) {
  try {
    const session = await requireSchoolAuth();
    const classId = request.nextUrl.searchParams.get("classId") || "";
    const academicYear = request.nextUrl.searchParams.get("academicYear") || "";

    if (!classId && !academicYear) {
      return NextResponse.json(
        { error: "classId or academicYear required", grs: [] },
        { status: 400 },
      );
    }

    // ── Class-scoped list (edit flow) ──
    if (classId) {
      const cls = await prisma.schoolClass.findFirst({
        where: { id: classId, schoolId: session.schoolId },
        select: { id: true, standard: true, section: true, academicYear: true, name: true },
      });
      if (!cls) {
        return NextResponse.json({ error: "Class not found", grs: [] }, { status: 404 });
      }

      const clsLabel = classLabel({
        standard: cls.standard,
        section: cls.section,
        className: cls.name,
      });

      const [students, grEntries] = await Promise.all([
        prisma.student.findMany({
          where: {
            schoolId: session.schoolId,
            AND: [
              {
                OR: [
                  { classId: cls.id },
                  { classId: null, standard: cls.standard, section: cls.section },
                ],
              },
              { grNumber: { not: null } },
              { NOT: { grNumber: "" } },
              { status: enrolledStudentStatusFilter() },
            ],
          },
          select: {
            ...STUDENT_NAME_SELECT,
            schoolClass: { select: { name: true, standard: true, section: true } },
          },
          orderBy: { grNumber: "asc" },
        }),
        prisma.generalRegisterEntry.findMany({
          where: {
            schoolId: session.schoolId,
            academicYear: cls.academicYear,
            OR: [
              { standard: cls.standard, section: cls.section },
              { student: { classId: cls.id } },
            ],
          },
          select: {
            id: true,
            grNumber: true,
            firstName: true,
            fatherName: true,
            surname: true,
            studentId: true,
            standard: true,
            section: true,
          },
        }),
      ]);

      const map = new Map<string, Row>();

      for (const s of students) {
        const gr = String(s.grNumber || "").trim();
        if (!gr) continue;
        const label =
          classLabel({
            standard: s.schoolClass?.standard || s.standard,
            section: s.schoolClass?.section || s.section,
            className: s.schoolClass?.name,
          }) || clsLabel;
        const names = resolveBilingualNames(s);
        map.set(gr, {
          grNumber: gr,
          studentId: s.id,
          ...names,
          source: "student",
          status: s.status,
          standard: s.schoolClass?.standard || s.standard || cls.standard,
          section: s.schoolClass?.section || s.section || cls.section,
          className: s.schoolClass?.name || cls.name,
          classLabel: label,
        });
      }

      for (const g of grEntries) {
        const gr = String(g.grNumber || "").trim();
        if (!gr) continue;
        const existing = map.get(gr);
        const grNames = resolveBilingualNames({
          firstName: g.firstName,
          middleName: g.fatherName,
          surname: g.surname,
        });
        const label =
          classLabel({ standard: g.standard, section: g.section }) || clsLabel;
        if (existing) {
          const hasExistingName = existing.name !== "—";
          map.set(gr, {
            ...existing,
            source: "both",
            name: hasExistingName ? existing.name : grNames.name,
            nameGu: existing.nameGu || grNames.nameGu,
            nameEn: existing.nameEn || grNames.nameEn,
            studentId: existing.studentId || g.studentId,
            standard: existing.standard || g.standard,
            section: existing.section || g.section,
            classLabel: existing.classLabel || label,
          });
        } else {
          map.set(gr, {
            grNumber: gr,
            studentId: g.studentId,
            ...grNames,
            source: "gr_entry",
            standard: g.standard,
            section: g.section,
            className: cls.name,
            classLabel: label,
          });
        }
      }

      const grs = Array.from(map.values()).sort((a, b) => sortGr(a.grNumber, b.grNumber));

      return NextResponse.json({
        class: cls,
        grs,
        total: grs.length,
      });
    }

    // ── Year-scoped list (new-student flow — class assigned later) ──
    const year = academicYear;
    const yearClasses = await prisma.schoolClass.findMany({
      where: { schoolId: session.schoolId, academicYear: year },
      select: { id: true, name: true, standard: true, section: true },
    });
    const yearClassIds = yearClasses.map((c) => c.id);
    const classById = new Map(yearClasses.map((c) => [c.id, c]));

    const [students, grEntries] = await Promise.all([
      prisma.student.findMany({
        where: {
          schoolId: session.schoolId,
          AND: [
            {
              OR: [
                { financialYear: year },
                ...(yearClassIds.length > 0 ? [{ classId: { in: yearClassIds } }] : []),
              ],
            },
            { grNumber: { not: null } },
            { NOT: { grNumber: "" } },
            { status: enrolledStudentStatusFilter() },
          ],
        },
        select: {
          ...STUDENT_NAME_SELECT,
          classId: true,
          schoolClass: { select: { name: true, standard: true, section: true } },
        },
        orderBy: { grNumber: "asc" },
      }),
      prisma.generalRegisterEntry.findMany({
        where: {
          schoolId: session.schoolId,
          academicYear: year,
        },
        select: {
          id: true,
          grNumber: true,
          firstName: true,
          fatherName: true,
          surname: true,
          studentId: true,
          standard: true,
          section: true,
        },
      }),
    ]);

    const map = new Map<string, Row>();

    for (const s of students) {
      const gr = String(s.grNumber || "").trim();
      if (!gr) continue;
      const linked = s.schoolClass || (s.classId ? classById.get(s.classId) : null);
      const label = classLabel({
        standard: linked?.standard || s.standard,
        section: linked?.section || s.section,
        className: linked?.name,
      });
      const names = resolveBilingualNames(s);
      map.set(gr, {
        grNumber: gr,
        studentId: s.id,
        ...names,
        source: "student",
        status: s.status,
        standard: linked?.standard || s.standard || null,
        section: linked?.section || s.section || null,
        className: linked?.name || null,
        classLabel: label,
      });
    }

    for (const g of grEntries) {
      const gr = String(g.grNumber || "").trim();
      if (!gr) continue;
      const existing = map.get(gr);
      const grNames = resolveBilingualNames({
        firstName: g.firstName,
        middleName: g.fatherName,
        surname: g.surname,
      });
      const label = classLabel({ standard: g.standard, section: g.section });
      if (existing) {
        const hasExistingName = existing.name !== "—";
        map.set(gr, {
          ...existing,
          source: "both",
          name: hasExistingName ? existing.name : grNames.name,
          nameGu: existing.nameGu || grNames.nameGu,
          nameEn: existing.nameEn || grNames.nameEn,
          studentId: existing.studentId || g.studentId,
          standard: existing.standard || g.standard,
          section: existing.section || g.section,
          classLabel: existing.classLabel || label,
        });
      } else {
        map.set(gr, {
          grNumber: gr,
          studentId: g.studentId,
          ...grNames,
          source: "gr_entry",
          standard: g.standard,
          section: g.section,
          className: null,
          classLabel: label,
        });
      }
    }

    const grs = Array.from(map.values()).sort((a, b) => {
      const byClass = (a.classLabel || "").localeCompare(b.classLabel || "", undefined, {
        numeric: true,
        sensitivity: "base",
      });
      if (byClass !== 0) return byClass;
      return sortGr(a.grNumber, b.grNumber);
    });

    return NextResponse.json({
      academicYear: year,
      grs,
      total: grs.length,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message, grs: [] }, { status: error.status });
    }
    console.error("GET /api/students/gr-list error:", error);
    return NextResponse.json({ error: "Failed to list GR numbers", grs: [] }, { status: 500 });
  }
}
