import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireSchoolAuth, AuthError } from "@/lib/auth";
import {
  ensureClassExam,
  getClassMarksSheetConfig,
  syncExamSubjects,
} from "@/lib/class-subjects";
import {
  parseTermRemarks,
  serializeTermRemarks,
  type MarksSheetSubjectDef,
} from "@/lib/results/marks-sheet-config";
import {
  assignSheetRanks,
  buildSubjectInput,
  computeStudentMarksSheet,
  type SubjectMarksInput,
} from "@/lib/results/marks-sheet-calculations";
import {
  assertTeacherMarksAccess,
  teacherSubjectCodesForClass,
} from "@/lib/teacher-scope";
import { assertSupervisorClassAccess } from "@/lib/supervisor-scope";
import { describeMarkChange, logMarkEdits, studentAuditLabel } from "@/lib/change-log";
import { mergeSheetAbsent } from "@/lib/results/exam-terms";
import { compareRollNumbers } from "@/lib/attendance";
import { studentFullNameGu } from "@/lib/student-names";
import { createResultVerifyToken } from "@/lib/results/verify-token";

function matchSubject(
  def: MarksSheetSubjectDef,
  examSubjects: { id: string; name: string; code: string | null }[],
) {
  return (
    examSubjects.find((s) => s.code === def.code) ||
    examSubjects.find((s) => s.name === def.name) ||
    null
  );
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "teacher", "clerk"]);
    const classId = request.nextUrl.searchParams.get("classId");
    if (!classId) return NextResponse.json({ error: "classId required" }, { status: 400 });

    await assertTeacherMarksAccess(session, classId);
    await assertSupervisorClassAccess(session, classId);
    const allowedCodes = await teacherSubjectCodesForClass(session, classId);

    const schoolClass = await prisma.schoolClass.findFirst({
      where: { id: classId, schoolId: session.schoolId },
      include: {
        students: {
          where: { status: { not: "archived" } },
        },
      },
    });
    if (!schoolClass) return NextResponse.json({ error: "Class not found" }, { status: 404 });

    const schoolRow = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { code: true, udiseCode: true },
    });
    const schoolCode = (schoolRow?.code || schoolRow?.udiseCode || "").trim();

    schoolClass.students.sort(
      (a, b) =>
        compareRollNumbers(a.rollNumber, b.rollNumber) ||
        a.surname.localeCompare(b.surname) ||
        a.firstName.localeCompare(b.firstName),
    );

    const { exam, sheetConfig } = await ensureClassExam(session.schoolId, schoolClass);
    const examSubjects = exam.subjects;

    const results = await prisma.examResult.findMany({
      where: { examId: exam.id },
      include: { subject: true },
    });

    const reportCards = await prisma.reportCard.findMany({
      where: { examId: exam.id },
    });

    const seatRows = await prisma.examSeatAssignment.findMany({
      where: { schoolId: session.schoolId, examId: exam.id },
      select: { studentId: true, termKey: true, seatNumber: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
    });
    const seatByStudent = new Map<string, string>();
    const seatTermOrder = ["final", "mid2", "mid1"];
    for (const st of schoolClass.students) {
      const list = seatRows.filter((s) => s.studentId === st.id && s.seatNumber?.trim());
      if (!list.length) continue;
      let picked = list[0];
      for (const tk of seatTermOrder) {
        const hit = list.find((s) => s.termKey === tk);
        if (hit) {
          picked = hit;
          break;
        }
      }
      if (picked?.seatNumber?.trim()) {
        seatByStudent.set(st.id, picked.seatNumber.trim());
      }
    }

    const students = schoolClass.students.map((st, idx) => {
      const rc = reportCards.find((r) => r.studentId === st.id);
      const seatNumber = seatByStudent.get(st.id) || null;
      const subjectInputs: SubjectMarksInput[] = sheetConfig.subjects.map((def) => {
        const examSub = matchSubject(def, examSubjects);
        const result = examSub
          ? results.find((r) => r.studentId === st.id && r.subjectId === examSub.id)
          : null;
        const term = parseTermRemarks(result?.remarks);
        return buildSubjectInput(
          def,
          term,
          result?.marksObtained ?? null,
          result?.achievementMarks ?? null,
          result?.graceMarks ?? null,
        );
      });

      const computed = computeStudentMarksSheet(sheetConfig, subjectInputs);
      const finalTotal = Number(computed.summaryCells.final) || 0;

      return {
        id: st.id,
        firstName: st.firstName,
        middleName: st.middleName,
        surname: st.surname,
        firstNameGu: st.firstNameGu,
        middleNameGu: st.middleNameGu,
        surnameGu: st.surnameGu,
        fatherName: st.fatherName,
        fatherNameGu: st.fatherNameGu,
        nameGu: studentFullNameGu(st),
        rollNumber: st.rollNumber,
        grNumber: st.grNumber,
        dateOfBirth: st.dateOfBirth,
        examSeatNumber: seatNumber,
        examNumber: seatNumber || rc?.passNumber || idx + 1,
        passNumber: seatNumber || rc?.passNumber || String(idx + 1),
        attendancePresent: rc?.attendancePresent ?? null,
        attendanceTotal: rc?.attendanceTotal ?? null,
        subjectInputs,
        computed,
        finalTotal,
        percentage: computed.footer.percentage,
      };
    });

    const ranked = assignSheetRanks(
      students.map((s) => ({ ...s, result: s.computed.footer.result || "" })),
    );
    const rows = await Promise.all(
      ranked.map(async (row) => {
        const verifyToken = await createResultVerifyToken({
          schoolId: session.schoolId,
          examId: exam.id,
          studentId: row.id,
        });
        return {
          ...row,
          verifyToken,
          computed: {
            ...row.computed,
            footer: {
              ...row.computed.footer,
              rank: row.rank,
              result: row.computed.footer.result || "",
              percentage: row.percentage,
            },
            summaryCells: {
              ...row.computed.summaryCells,
              rank: row.rank,
              result: row.computed.footer.result || "",
              percentage: row.percentage,
            },
          },
        };
      }),
    );

    return NextResponse.json({
      class: {
        id: schoolClass.id,
        name: schoolClass.name,
        standard: schoolClass.standard,
        section: schoolClass.section,
        stream: schoolClass.stream,
        academicYear: schoolClass.academicYear,
      },
      schoolCode,
      exam: { id: exam.id, isPublished: exam.isPublished },
      config: {
        ...sheetConfig,
        subjects: allowedCodes
          ? sheetConfig.subjects.filter((s) =>
              allowedCodes.map((c) => c.toUpperCase()).includes(s.code.toUpperCase()),
            )
          : sheetConfig.subjects,
      },
      examSubjects: examSubjects.map((s) => ({ id: s.id, name: s.name, code: s.code })),
      students: rows.map((row) =>
        allowedCodes
          ? {
              ...row,
              subjectInputs: row.subjectInputs.filter((s) =>
                allowedCodes
                  .map((c) => c.toUpperCase())
                  .includes(String(s.subject.code || "").toUpperCase()),
              ),
            }
          : row,
      ),
      editableSubjectCodes: allowedCodes,
    });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Failed to load marks sheet" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "teacher", "clerk"]);
    const body = await request.json();
    const { examId, classId, students } = body;

    if (!examId || !classId || !Array.isArray(students)) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    await assertTeacherMarksAccess(session, classId);
    await assertSupervisorClassAccess(session, classId);
    const allowedCodes = await teacherSubjectCodesForClass(session, classId);
    if (allowedCodes && allowedCodes.length === 0) {
      return NextResponse.json(
        { error: "No timetable subjects assigned to you for this class" },
        { status: 403 },
      );
    }
    const allowedSet = allowedCodes
      ? new Set(allowedCodes.map((c) => c.toUpperCase()))
      : null;

    const exam = await prisma.exam.findFirst({
      where: { id: examId, schoolId: session.schoolId },
      include: { subjects: { orderBy: { sortOrder: "asc" } } },
    });
    if (!exam) return NextResponse.json({ error: "Exam not found" }, { status: 404 });

    const schoolClass = await prisma.schoolClass.findFirst({
      where: { id: classId, schoolId: session.schoolId },
    });
    if (!schoolClass) return NextResponse.json({ error: "Class not found" }, { status: 404 });

    const sheetConfig = await getClassMarksSheetConfig(
      classId,
      schoolClass.standard,
      schoolClass.stream,
      session.schoolId,
    );
    const examSubjects = await syncExamSubjects(exam.id, sheetConfig.subjects);
    const existingRows = await prisma.examResult.findMany({ where: { examId } });
    const beforeByKey = new Map(existingRows.map((row) => [`${row.studentId}:${row.subjectId}`, row]));
    const markEdits: { studentId: string; studentLabel: string; line: string }[] = [];

    for (const st of students) {
      for (const sub of st.subjectInputs || []) {
        const def = sheetConfig.subjects.find((s) => s.code === sub.subjectCode);
        if (!def) continue;
        if (allowedSet && !allowedSet.has(def.code.toUpperCase())) continue;
        const examSub = matchSubject(def, examSubjects);
        if (!examSub) continue;

        const before = beforeByKey.get(`${st.studentId}:${examSub.id}`);
        const previousRemarks = parseTermRemarks(before?.remarks);
        const remarks = serializeTermRemarks({
          first: sub.first,
          second: sub.second,
          third: sub.third,
          scores: sub.scores || {},
          internalScores: sub.internalScores || {},
          internal: sub.internal,
          special: sub.special,
          letterGrade: sub.letterGrade,
          absent: mergeSheetAbsent(previousRemarks.absent, {
            absent: sub.absent,
            first: sub.first,
            second: sub.second,
            third: sub.third,
            annual: sub.annual,
            scores: sub.scores || {},
          }),
        });
        const line = describeMarkChange(def.name, before ? {
          marksObtained: before.marksObtained,
          isAbsent: before.isAbsent,
          graceMarks: before.graceMarks,
          achievementMarks: before.achievementMarks,
          remarks: before.remarks,
        } : null, {
          marksObtained: Number(sub.annual) || 0,
          graceMarks: Number(sub.grace) || 0,
          achievementMarks: Number(sub.achievement) || 0,
          remarks,
        });
        if (line) markEdits.push({ studentId: st.studentId, studentLabel: "", line });

        await prisma.examResult.upsert({
          where: {
            examId_subjectId_studentId: {
              examId,
              subjectId: examSub.id,
              studentId: st.studentId,
            },
          },
          create: {
            examId,
            subjectId: examSub.id,
            studentId: st.studentId,
            marksObtained: Number(sub.annual) || 0,
            achievementMarks: Number(sub.achievement) || 0,
            graceMarks: Number(sub.grace) || 0,
            remarks,
            grade: sub.letterGrade || null,
          },
          update: {
            marksObtained: Number(sub.annual) || 0,
            achievementMarks: Number(sub.achievement) || 0,
            graceMarks: Number(sub.grace) || 0,
            remarks,
            grade: sub.letterGrade || null,
          },
        });
      }

      if (!allowedSet) {
        const existing = await prisma.reportCard.findFirst({
          where: { studentId: st.studentId, examId },
        });
        const rcData = {
          studentId: st.studentId,
          examId,
          academicYear: exam.academicYear,
          standard: exam.standard || "",
          section: exam.section,
          passNumber: st.passNumber || null,
          attendancePresent: st.attendancePresent != null ? Number(st.attendancePresent) : null,
          attendanceTotal: st.attendanceTotal != null ? Number(st.attendanceTotal) : null,
          totalMarks: st.finalTotal ?? null,
          percentage: st.percentage ?? null,
          result: st.result || null,
          isPublished: exam.isPublished,
        };
        if (existing) await prisma.reportCard.update({ where: { id: existing.id }, data: rcData });
        else await prisma.reportCard.create({ data: rcData });
      }
    }

    if (markEdits.length) {
      const ids = [...new Set(markEdits.map((row) => row.studentId))];
      const people = await prisma.student.findMany({
        where: { schoolId: session.schoolId, id: { in: ids } },
        select: {
          id: true,
          firstName: true,
          middleName: true,
          surname: true,
          firstNameGu: true,
          middleNameGu: true,
          surnameGu: true,
          grNumber: true,
        },
      });
      const labels = new Map(people.map((person) => [person.id, studentAuditLabel(person)]));
      await logMarkEdits(
        session,
        exam.name,
        markEdits.map((row) => ({ ...row, studentLabel: labels.get(row.studentId) || "Student" })),
      );
    }

    return NextResponse.json({ success: true, count: students.length });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Failed to save marks sheet" }, { status: 500 });
  }
}
