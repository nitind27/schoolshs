import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireSchoolAuth, AuthError } from "@/lib/auth";
import { requireSchoolFeature } from "@/lib/school-feature-access";
import { ensureClassExam } from "@/lib/class-subjects";
import { assertTeacherMarksAccess } from "@/lib/teacher-scope";
import { assertSupervisorClassAccess } from "@/lib/supervisor-scope";
import { compareRollNumbers } from "@/lib/attendance";
import { studentFullNameGu } from "@/lib/student-names";
import {
  activeExamTerms,
  getTerm,
  isComputerTerm,
  isValidTermKey,
  parseExamTermMeta,
  resolveTermAttendanceForStudent,
  serializeExamTermMeta,
  type ExamTermMeta,
} from "@/lib/results/exam-terms";

function buildTermSummaries(meta: ExamTermMeta, studentIds: string[]) {
  const terms = activeExamTerms(meta).filter((t) => !isComputerTerm(t));
  const attMap = meta.termAttendance || {};
  return terms.map((term) => {
    const rec = attMap[term.key];
    const totalDays = rec?.totalDays ?? 0;
    const studentsMap = rec?.students || {};
    let filledCount = 0;
    for (const sid of studentIds) {
      if (Object.prototype.hasOwnProperty.call(studentsMap, sid) && studentsMap[sid] != null) {
        filledCount += 1;
      }
    }
    return {
      key: term.key,
      labelEn: term.labelEn,
      labelGu: term.labelGu,
      role: term.role,
      totalDays,
      filledCount,
      studentCount: studentIds.length,
      updatedAt: rec?.updatedAt ?? null,
    };
  });
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "teacher", "clerk"]);
    await requireSchoolFeature(session.schoolId, "results");

    const { searchParams } = new URL(request.url);
    const classId = searchParams.get("classId")?.trim() || "";
    const termParam = searchParams.get("term")?.trim() || "";

    if (!classId) {
      return NextResponse.json({ error: "classId required" }, { status: 400 });
    }

    await assertTeacherMarksAccess(session, classId);
    await assertSupervisorClassAccess(session, classId);

    const schoolClass = await prisma.schoolClass.findFirst({
      where: { id: classId, schoolId: session.schoolId },
      include: {
        students: {
          where: { status: { not: "archived" } },
          select: {
            id: true,
            firstName: true,
            middleName: true,
            surname: true,
            firstNameGu: true,
            middleNameGu: true,
            surnameGu: true,
            rollNumber: true,
            grNumber: true,
          },
        },
      },
    });

    if (!schoolClass) {
      return NextResponse.json({ error: "Class not found" }, { status: 404 });
    }

    schoolClass.students.sort(
      (a, b) =>
        compareRollNumbers(a.rollNumber, b.rollNumber) ||
        a.surname.localeCompare(b.surname) ||
        a.firstName.localeCompare(b.firstName),
    );

    const { exam } = await ensureClassExam(session.schoolId, schoolClass);
    const meta = parseExamTermMeta(exam.termMeta);
    const availableTerms = activeExamTerms(meta).filter((t) => !isComputerTerm(t));

    const resolvedTermKey =
      termParam && isValidTermKey(termParam, meta) && !isComputerTerm(getTerm(meta, termParam)!)
        ? termParam
        : availableTerms[0]?.key || "mid1";
    const activeTerm = getTerm(meta, resolvedTermKey) || availableTerms[0] || null;

    const studentIds = schoolClass.students.map((s) => s.id);
    const [seatRows, reportCards] = await Promise.all([
      prisma.examSeatAssignment.findMany({
        where: { schoolId: session.schoolId, examId: exam.id },
        select: { studentId: true, termKey: true, seatNumber: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.reportCard.findMany({
        where: { examId: exam.id },
        select: { studentId: true, attendancePresent: true, attendanceTotal: true },
      }),
    ]);

    const seatByStudent = new Map<string, string>();
    for (const sid of studentIds) {
      const list = seatRows.filter((s) => s.studentId === sid && s.seatNumber?.trim());
      if (!list.length) continue;
      const exact = list.find((s) => s.termKey === resolvedTermKey);
      const preferred =
        exact ||
        list.find((s) => s.termKey === "final") ||
        list.find((s) => s.termKey === "mid2") ||
        list.find((s) => s.termKey === "mid1") ||
        list[0];
      if (preferred?.seatNumber?.trim()) {
        seatByStudent.set(sid, preferred.seatNumber.trim());
      }
    }

    const rcByStudent = new Map(reportCards.map((r) => [r.studentId, r]));
    const currentRecord = activeTerm ? meta.termAttendance?.[activeTerm.key] : undefined;
    const totalDays = currentRecord?.totalDays ?? 0;

    const students = schoolClass.students.map((st) => {
      const rc = rcByStudent.get(st.id);
      const resolved = resolveTermAttendanceForStudent(meta, st.id, {
        present: rc?.attendancePresent ?? null,
        total: rc?.attendanceTotal ?? null,
      });
      const presentDays =
        activeTerm &&
        currentRecord &&
        Object.prototype.hasOwnProperty.call(currentRecord.students, st.id)
          ? currentRecord.students[st.id]
          : null;

      return {
        studentId: st.id,
        firstName: st.firstName,
        middleName: st.middleName,
        surname: st.surname,
        firstNameGu: st.firstNameGu,
        middleNameGu: st.middleNameGu,
        surnameGu: st.surnameGu,
        nameGu: studentFullNameGu(st),
        rollNumber: st.rollNumber,
        grNumber: st.grNumber,
        examSeatNumber: seatByStudent.get(st.id) || null,
        presentDays: presentDays ?? null,
        sem1: resolved.sem1,
        sem2: resolved.sem2,
        annual: resolved.annual,
      };
    });

    return NextResponse.json({
      class: {
        id: schoolClass.id,
        name: schoolClass.name,
        standard: schoolClass.standard,
        section: schoolClass.section,
        academicYear: schoolClass.academicYear,
        studentCount: schoolClass.students.length,
      },
      exam: {
        id: exam.id,
        name: exam.name,
        isPublished: exam.isPublished,
      },
      term: activeTerm
        ? {
            key: activeTerm.key,
            labelEn: activeTerm.labelEn,
            labelGu: activeTerm.labelGu,
            role: activeTerm.role,
          }
        : null,
      totalDays,
      terms: buildTermSummaries(meta, studentIds),
      students,
    });
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("GET /api/results/exam-attendance:", e);
    return NextResponse.json(
      { error: "Failed to load exam attendance" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "teacher", "clerk"]);
    await requireSchoolFeature(session.schoolId, "results");

    const body = await request.json();
    const classId = String(body.classId || "").trim();
    const termKey = String(body.term || "").trim();
    const rawTotal = body.totalDays;
    const incomingEntries = Array.isArray(body.students)
      ? body.students
      : Array.isArray(body.entries)
        ? body.entries
        : [];

    if (!classId || !termKey) {
      return NextResponse.json(
        { error: "classId and term are required" },
        { status: 400 },
      );
    }

    await assertTeacherMarksAccess(session, classId);
    await assertSupervisorClassAccess(session, classId);

    const parsedTotal =
      rawTotal === null || rawTotal === undefined || rawTotal === ""
        ? 0
        : Math.round(Number(rawTotal));
    if (!Number.isFinite(parsedTotal) || parsedTotal < 0 || parsedTotal > 366) {
      return NextResponse.json(
        { error: "કુલ દિવસ 0 થી 366 ની વચ્ચે હોવા જોઈએ" },
        { status: 400 },
      );
    }

    const schoolClass = await prisma.schoolClass.findFirst({
      where: { id: classId, schoolId: session.schoolId },
      include: {
        students: {
          where: { status: { not: "archived" } },
          select: { id: true },
        },
      },
    });
    if (!schoolClass) {
      return NextResponse.json({ error: "Class not found" }, { status: 404 });
    }

    const { exam } = await ensureClassExam(session.schoolId, schoolClass);
    const meta = parseExamTermMeta(exam.termMeta);
    const term = getTerm(meta, termKey);
    if (!term || !isValidTermKey(termKey, meta) || isComputerTerm(term)) {
      return NextResponse.json({ error: "Invalid exam term" }, { status: 400 });
    }

    const validStudentIds = new Set(schoolClass.students.map((s) => s.id));
    const existingStudentsMap = {
      ...(meta.termAttendance?.[termKey]?.students || {}),
    };

    const nextStudentsMap: Record<string, number> = { ...existingStudentsMap };
    let saved = 0;

    for (const row of incomingEntries) {
      if (!row || typeof row !== "object") continue;
      const item = row as { studentId?: unknown; presentDays?: unknown };
      const sid = String(item.studentId || "").trim();
      if (!sid || !validStudentIds.has(sid)) continue;

      const rawPresent = item.presentDays;
      if (rawPresent === null || rawPresent === undefined || rawPresent === "") {
        delete nextStudentsMap[sid];
        continue;
      }

      const presentNum = Math.round(Number(rawPresent));
      if (!Number.isFinite(presentNum) || presentNum < 0) {
        return NextResponse.json(
          { error: "હાજર દિવસ 0 અથવા તેનાથી વધુ હોવા જોઈએ" },
          { status: 400 },
        );
      }
      if (parsedTotal === 0 && presentNum > 0) {
        return NextResponse.json(
          { error: "પહેલા આ પરીક્ષાના કુલ દિવસ (હાજરી કુલ) દાખલ કરો" },
          { status: 400 },
        );
      }
      if (presentNum > parsedTotal) {
        return NextResponse.json(
          { error: `હાજર દિવસ (${presentNum}) કુલ દિવસ (${parsedTotal}) થી વધુ ન હોઈ શકે` },
          { status: 400 },
        );
      }

      nextStudentsMap[sid] = presentNum;
      saved += 1;
    }

    const nextAttendanceMap = { ...(meta.termAttendance || {}) };
    if (parsedTotal === 0 && Object.keys(nextStudentsMap).length === 0) {
      delete nextAttendanceMap[termKey];
    } else {
      nextAttendanceMap[termKey] = {
        totalDays: parsedTotal,
        students: nextStudentsMap,
        updatedAt: new Date().toISOString(),
      };
    }

    const nextMeta: ExamTermMeta = {
      ...meta,
      termAttendance: Object.keys(nextAttendanceMap).length
        ? nextAttendanceMap
        : undefined,
    };

    await prisma.exam.update({
      where: { id: exam.id },
      data: { termMeta: serializeExamTermMeta(nextMeta) },
    });

    // Keep ReportCard.attendanceTotal / attendancePresent in sync for legacy readers & certificates
    const existingCards = await prisma.reportCard.findMany({
      where: { examId: exam.id, studentId: { in: Array.from(validStudentIds) } },
      select: { id: true, studentId: true },
    });
    const cardByStudent = new Map(existingCards.map((c) => [c.studentId, c]));

    for (const sid of validStudentIds) {
      const resolved = resolveTermAttendanceForStudent(nextMeta, sid);
      const existing = cardByStudent.get(sid);
      if (resolved.annual.total != null || resolved.annual.present != null) {
        if (existing) {
          await prisma.reportCard.update({
            where: { id: existing.id },
            data: {
              attendanceTotal: resolved.annual.total,
              attendancePresent: resolved.annual.present,
            },
          });
        } else {
          await prisma.reportCard.create({
            data: {
              studentId: sid,
              examId: exam.id,
              academicYear: exam.academicYear,
              standard: exam.standard || "",
              section: exam.section,
              attendanceTotal: resolved.annual.total,
              attendancePresent: resolved.annual.present,
              isPublished: exam.isPublished,
            },
          });
        }
      } else if (existing) {
        await prisma.reportCard.update({
          where: { id: existing.id },
          data: {
            attendanceTotal: null,
            attendancePresent: null,
          },
        });
      }
    }

    return NextResponse.json({
      success: true,
      saved,
      totalDays: parsedTotal,
      terms: buildTermSummaries(nextMeta, Array.from(validStudentIds)),
    });
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("POST /api/results/exam-attendance:", e);
    return NextResponse.json(
      { error: "Failed to save exam attendance" },
      { status: 500 },
    );
  }
}
