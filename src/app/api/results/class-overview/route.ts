import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireSchoolAuth, AuthError } from "@/lib/auth";
import { ensureClassExam, getClassMarksSheetConfig, syncExamSubjects } from "@/lib/class-subjects";
import { computeResultStatus, computeStudentTotals } from "@/lib/results/calculations";
import { loadSchoolExamRules } from "@/lib/results/exam-stats";
import {
  combineStoredTermMarks,
  orderedComponentTerms,
  parseExamTermMeta,
  parseTermRemarks,
  readTermInternalScore,
  readTermScore,
} from "@/lib/results/exam-terms";
import { getTeacherScope, assertTeacherMarksAccess } from "@/lib/teacher-scope";
import { DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";
import { compareRollNumbers } from "@/lib/attendance";
import { studentFullNameGu } from "@/lib/student-names";
import {
  buildUpperPrimary404SubjectRowsFromResults,
  isUpperPrimary404Standard,
  pragatiSessionTotals,
} from "@/lib/results/pragati-patrak";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "teacher", "clerk"]);
    const { searchParams } = new URL(request.url);
    const classId = searchParams.get("classId");
    const academicYear = searchParams.get("academicYear") || DEFAULT_ACADEMIC_YEAR;
    const schoolRow = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { code: true, udiseCode: true },
    });
    const schoolCode = schoolRow?.code || schoolRow?.udiseCode || "";

    if (!classId) {
      const teacherScope =
        session.role === "teacher" ? await getTeacherScope(session, { academicYear }) : null;
      const allowedIds = teacherScope
        ? new Set(
            teacherScope.classes
              .filter((c) => c.isHomeroom || c.canEnterMarks || c.isTeaching)
              .map((c) => c.id),
          )
        : null;

      if (allowedIds && allowedIds.size === 0) {
        return NextResponse.json({
          classes: [],
          academicYear,
          defaultClassId: teacherScope?.defaultClassId ?? null,
        });
      }

      const classes = await prisma.schoolClass.findMany({
        where: {
          schoolId: session.schoolId,
          academicYear,
          ...(allowedIds ? { id: { in: Array.from(allowedIds) } } : {}),
        },
        orderBy: [{ standard: "asc" }, { section: "asc" }],
        include: {
          classTeacher: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              firstNameGu: true,
              lastNameGu: true,
            },
          },
          _count: { select: { students: true } },
        },
      });

      const exams = await prisma.exam.findMany({
        where: { schoolId: session.schoolId, academicYear, examType: "Annual" },
        select: {
          id: true,
          standard: true,
          section: true,
          isPublished: true,
          termMeta: true,
          _count: { select: { results: true } },
        },
        orderBy: { createdAt: "asc" },
      });
      const termMetaByExam = new Map(
        exams.map((e) => [e.id, parseExamTermMeta(e.termMeta)]),
      );

      // Per-class result stats for hub cards: total / boys / girls / pass /
      // fail / pending — pass-fail marks thi j compute thay chhe (DB ma
      // saved ReportCard.result par aadhar nahi, e juNo/galat hoi shake).
      const classIds = classes.map((c) => c.id);
      const examIds = exams.map((e) => e.id);
      const [classStudents, examResults, examRules] = await Promise.all([
        classIds.length
          ? prisma.student.findMany({
              where: { schoolId: session.schoolId, classId: { in: classIds }, status: { not: "archived" } },
              select: { id: true, classId: true, gender: true },
            })
          : Promise.resolve([] as { id: string; classId: string | null; gender: string | null }[]),
        examIds.length
          ? prisma.examResult.findMany({
              where: { examId: { in: examIds } },
              select: {
                examId: true,
                studentId: true,
                marksObtained: true,
                achievementMarks: true,
                graceMarks: true,
                isAbsent: true,
                remarks: true,
                subject: { select: { code: true, name: true, maxMarks: true } },
              },
            })
          : Promise.resolve([] as {
              examId: string;
              studentId: string;
              marksObtained: number;
              achievementMarks: number;
              graceMarks: number;
              isAbsent: boolean;
              remarks: string | null;
              subject: { code: string | null; name: string; maxMarks: number };
            }[]),
        loadSchoolExamRules(session.schoolId),
      ]);

      const studentsByClass = new Map<string, typeof classStudents>();
      for (const s of classStudents) {
        if (!s.classId) continue;
        const list = studentsByClass.get(s.classId) || [];
        list.push(s);
        studentsByClass.set(s.classId, list);
      }
      const genderByStudent = new Map(classStudents.map((s) => [s.id, s.gender]));
      const resultsByExamStudent = new Map<string, typeof examResults>();
      for (const r of examResults) {
        const key = `${r.examId}:${r.studentId}`;
        const list = resultsByExamStudent.get(key) || [];
        list.push(r);
        resultsByExamStudent.set(key, list);
      }

      const statsForClass = (cls: (typeof classes)[number], examId: string | null) => {
        const studs = studentsByClass.get(cls.id) || [];
        const total = studs.length;
        const boys = studs.filter((s) => s.gender === "Male").length;
        const girls = studs.filter((s) => s.gender === "Female").length;
        let pass = 0;
        let fail = 0;
        let boysPass = 0;
        let girlsPass = 0;
        if (examId) {
          const meta = termMetaByExam.get(examId);
          const compTerms = meta ? orderedComponentTerms(meta) : [];
          const isUpper404 = isUpperPrimary404Standard(schoolCode, cls.standard);
          for (const s of studs) {
            const rows = resultsByExamStudent.get(`${examId}:${s.id}`) || [];
            if (isUpper404) {
              const pRows = buildUpperPrimary404SubjectRowsFromResults(rows, {
                schoolCode,
                standard: cls.standard,
                termMeta: meta ?? undefined,
              });
              if (!pRows?.length) continue;
              const tot = pragatiSessionTotals(pRows, "sem1", schoolCode, cls.standard);
              if (tot.percentage == null) continue;
              if (tot.result === "નાપાસ") {
                fail += 1;
              } else {
                pass += 1;
                if (genderByStudent.get(s.id) === "Male") boysPass += 1;
                else if (genderByStudent.get(s.id) === "Female") girlsPass += 1;
              }
              continue;
            }
            const inputs = rows.map((r) => {
              // Term-wise marks remarks JSON ma hoy chhe (scores.mid1 wagere) —
              // builder ni jem paper+internal bhega kari ne subject obtained kadho.
              let obtained = Number(r.marksObtained || 0);
              let max = Number(r.subject.maxMarks || 0);
              if (compTerms.length && obtained <= 0) {
                const td = parseTermRemarks(r.remarks);
                let termObtained = 0;
                let termMax = 0;
                for (const term of compTerms) {
                  const comb = combineStoredTermMarks(
                    readTermScore(term, td, null),
                    readTermInternalScore(term, td),
                  );
                  if (comb == null) continue;
                  termObtained += comb;
                  termMax +=
                    Number(term.totalMax || 0) > 0
                      ? Number(term.totalMax)
                      : Number(term.maxMarks || 0) + Number(term.internalMax || 0);
                }
                if (termMax > 0) {
                  obtained = termObtained;
                  max = termMax;
                }
              }
              return {
                marksObtained: obtained,
                achievementMarks: r.achievementMarks,
                graceMarks: r.graceMarks,
                maxMarks: max,
                isAbsent: r.isAbsent,
              };
            });
            const hasAny = inputs.some(
              (i) => i.isAbsent || (i.marksObtained || 0) > 0 || (i.graceMarks || 0) > 0 || (i.achievementMarks || 0) > 0,
            );
            if (!hasAny) continue;
            const totals = computeStudentTotals(inputs, examRules);
            const status = computeResultStatus(
              totals.percentage,
              totals.totalGrace,
              examRules,
              inputs,
            );
            if (status === "નાપાસ થાય છે") {
              fail += 1;
            } else {
              pass += 1;
              if (genderByStudent.get(s.id) === "Male") boysPass += 1;
              else if (genderByStudent.get(s.id) === "Female") girlsPass += 1;
            }
          }
        }
        const decided = pass + fail;
        return {
          total,
          boys,
          girls,
          pass,
          fail,
          pending: total - decided,
          boysPass,
          girlsPass,
          passPercent: decided > 0 ? Math.round((pass / decided) * 1000) / 10 : 0,
        };
      };

      const scopeById = new Map(teacherScope?.classes.map((c) => [c.id, c]) ?? []);
      const overview = classes.map((cls) => {
        const matching = exams.filter(
          (e) => e.standard === cls.standard && e.section === cls.section,
        );
        const exam = matching.find((e) => e._count.results > 0) || matching[0];
        const scoped = scopeById.get(cls.id);
        return {
          id: cls.id,
          name: cls.name,
          standard: cls.standard,
          section: cls.section,
          academicYear: cls.academicYear,
          studentCount: cls._count.students,
          classTeacher: cls.classTeacher,
          examId: exam?.id ?? null,
          isPublished: exam?.isPublished ?? false,
          isHomeroom: scoped?.isHomeroom ?? false,
          isTeaching: scoped?.isTeaching ?? false,
          canEnterMarks: scoped?.canEnterMarks ?? session.role !== "teacher",
          subjects: scoped?.subjects ?? [],
          subjectCodes: scoped?.subjectCodes ?? [],
          stats: statsForClass(cls, exam?.id ?? null),
        };
      });

      return NextResponse.json({
        classes: overview,
        academicYear,
        defaultClassId: teacherScope?.defaultClassId ?? null,
      });
    }

    await assertTeacherMarksAccess(session, classId);

    const schoolClass = await prisma.schoolClass.findFirst({
      where: { id: classId, schoolId: session.schoolId },
      include: {
        classTeacher: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            firstNameGu: true,
            lastNameGu: true,
          },
        },
        students: {
          where: { status: { not: "archived" } },
        },
      },
    });
    if (!schoolClass) return NextResponse.json({ error: "Class not found" }, { status: 404 });

    schoolClass.students.sort(
      (a, b) =>
        compareRollNumbers(a.rollNumber, b.rollNumber) ||
        a.surname.localeCompare(b.surname) ||
        a.firstName.localeCompare(b.firstName),
    );

    let exam = await prisma.exam.findFirst({
      where: {
        schoolId: session.schoolId,
        standard: schoolClass.standard,
        section: schoolClass.section,
        academicYear: schoolClass.academicYear,
        examType: "Annual",
      },
      include: { subjects: { orderBy: { sortOrder: "asc" } } },
    });

    const results = exam
      ? await prisma.examResult.findMany({ where: { examId: exam.id }, include: { subject: true } })
      : [];
    const reportCards = exam
      ? await prisma.reportCard.findMany({ where: { examId: exam.id } })
      : [];

    const sheetConfig = await getClassMarksSheetConfig(
      schoolClass.id,
      schoolClass.standard,
      schoolClass.stream,
      session.schoolId,
    );
    if (exam) {
      await syncExamSubjects(exam.id, sheetConfig.subjects);
      exam = await prisma.exam.findFirst({
        where: { id: exam.id },
        include: { subjects: { orderBy: { sortOrder: "asc" } } },
      });
    }
    const subjectCount = exam?.subjects.length || sheetConfig.subjects.length;

    const examMeta = exam ? parseExamTermMeta(exam.termMeta) : null;
    const compTerms = examMeta ? orderedComponentTerms(examMeta) : [];
    const enteredObtained = (r: (typeof results)[number]) => {
      const stored = Number(r.marksObtained || 0);
      if (stored > 0 || !compTerms.length) return stored;
      const td = parseTermRemarks(r.remarks);
      let sum = 0;
      let any = false;
      for (const term of compTerms) {
        const comb = combineStoredTermMarks(
          readTermScore(term, td, null),
          readTermInternalScore(term, td),
        );
        if (comb == null) continue;
        any = true;
        sum += comb;
      }
      return any ? sum : stored;
    };

    const isUpper404 = isUpperPrimary404Standard(schoolCode, schoolClass.standard);
    const students = schoolClass.students.map((st) => {
      const studentResults = results.filter((r) => r.studentId === st.id);
      const rc = reportCards.find((r) => r.studentId === st.id);
      if (isUpper404 && exam) {
        const pRows = buildUpperPrimary404SubjectRowsFromResults(studentResults, {
          schoolCode,
          standard: schoolClass.standard,
          termMeta: examMeta ?? undefined,
        });
        const tot = pRows
          ? pragatiSessionTotals(pRows, "sem1", schoolCode, schoolClass.standard)
          : null;
        const filled404 = pRows
          ? pRows.filter(
              (r) => r.sem1Max != null && (r.sem1Obtained != null || r.sem1Absent),
            ).length
          : 0;
        const target404 = 8;
        const marksStatus: "pending" | "partial" | "complete" =
          filled404 >= target404 ? "complete" : filled404 > 0 ? "partial" : "pending";
        const resultGu =
          tot?.result === "પાસ"
            ? "પાસ થાય છે"
            : tot?.result === "નાપાસ"
              ? "નાપાસ થાય છે"
              : rc?.result ?? null;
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
          section: st.section,
          marksStatus,
          marksFilled: filled404,
          totalSubjects: target404,
          totalMarks: tot && tot.percentage != null ? tot.obtained : null,
          percentage: tot?.percentage ?? null,
          grade: tot?.grade || null,
          rank: tot?.result === "પાસ" ? (rc?.rank ?? null) : null,
          result: resultGu,
          isPublished: rc?.isPublished ?? false,
        };
      }
      const filled = studentResults.filter((r) => enteredObtained(r) > 0 || r.isAbsent).length;
      let marksStatus: "pending" | "partial" | "complete" = "pending";
      if (filled >= subjectCount) marksStatus = "complete";
      else if (filled > 0) marksStatus = "partial";

      const totals = studentResults.length
        ? computeStudentTotals(
            studentResults.map((r) => ({
              marksObtained: enteredObtained(r),
              achievementMarks: r.achievementMarks,
              graceMarks: r.graceMarks,
              maxMarks: r.subject.maxMarks,
              isAbsent: r.isAbsent,
            })),
          )
        : null;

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
        section: st.section,
        marksStatus,
        marksFilled: filled,
        totalSubjects: subjectCount,
        totalMarks:
          rc?.totalMarks != null && Number(rc.totalMarks) > 0
            ? rc.totalMarks
            : totals?.totalFinal ?? rc?.totalMarks ?? null,
        percentage:
          rc?.percentage != null && Number(rc.percentage) > 0
            ? rc.percentage
            : totals?.percentage ?? rc?.percentage ?? null,
        grade: rc?.grade ?? totals?.grade ?? null,
        rank: rc?.rank ?? null,
        result: rc?.result ?? null,
        isPublished: rc?.isPublished ?? false,
      };
    });

    return NextResponse.json({
      class: {
        id: schoolClass.id,
        name: schoolClass.name,
        standard: schoolClass.standard,
        section: schoolClass.section,
        academicYear: schoolClass.academicYear,
        classTeacher: schoolClass.classTeacher,
        studentCount: schoolClass.students.length,
      },
      exam,
      students,
      stats: {
        total: students.length,
        complete: students.filter((s) => s.marksStatus === "complete").length,
        partial: students.filter((s) => s.marksStatus === "partial").length,
        pending: students.filter((s) => s.marksStatus === "pending").length,
        published: Boolean(exam?.isPublished),
      },
    });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "teacher", "clerk"]);
    const body = await request.json();

    if (body.action === "ensure_session") {
      const classId = body.classId as string;
      const schoolClass = await prisma.schoolClass.findFirst({
        where: { id: classId, schoolId: session.schoolId },
      });
      if (!schoolClass) return NextResponse.json({ error: "Class not found" }, { status: 404 });

      const { exam } = await ensureClassExam(session.schoolId, schoolClass, {
        reopeningDate: body.reopeningDate || null,
      });

      return NextResponse.json({ exam, class: schoolClass });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
