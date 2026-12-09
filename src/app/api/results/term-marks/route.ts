import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireSchoolAuth, AuthError } from "@/lib/auth";
import { ensureClassExam, getClassMarksSheetConfig } from "@/lib/class-subjects";
import type { MarksSheetConfig } from "@/lib/results/marks-sheet-config";
import {
  activeExamTerms,
  buildStudentTermRows,
  clampTermMarks,
  computeTermCompletion,
  defaultExamTermMeta,
  getTerm,
  isValidTermKey,
  metaFromTemplateTerms,
  filterSubjectsForTerm,
  parseExamTermMeta,
  parseTermRemarks,
  pickSubjectMarkField,
  resolveTermInternalMax,
  resolveTermPassMarks,
  serializeExamTermMeta,
  serializeTermRemarks,
  TERM_INTERNAL_MARK_KEYS,
  TERM_PAPER_MARK_KEYS,
  termAllowsSubject,
  termShowsInternalSplit,
  readTermAbsent,
  writeTermAbsent,
  writeTermInternalScore,
  writeTermScore,
  type ExamTermKey,
  type ExamTermMeta,
} from "@/lib/results/exam-terms";
import {
  assertTeacherMarksAccess,
  teacherSubjectCodesForClass,
  filterByTeacherSubjects,
} from "@/lib/teacher-scope";
import { assertSupervisorClassAccess } from "@/lib/supervisor-scope";
import { describeMarkChange, logMarkEdits, studentAuditLabel } from "@/lib/change-log";
import { summarizeTermMarks } from "@/lib/results/exam-rules";
import {
  summarizeUpperPrimary404Term,
  upperPrimary404SessionForTerm,
} from "@/lib/results/pragati-patrak";
import { loadSchoolExamRules } from "@/lib/results/exam-stats";
import { compareRollNumbers } from "@/lib/attendance";
import { createResultVerifyToken } from "@/lib/results/verify-token";

function termStatsForExam(
  meta: ExamTermMeta,
  sheetConfig: MarksSheetConfig,
  students: Array<{ id: string }>,
  results: Array<{ studentId: string; subjectId: string; marksObtained: number; remarks: string | null }>,
  examSubjects: Array<{ id: string; code: string | null; name: string }>,
) {
  return activeExamTerms(meta).map((term) => {
    const rows = buildStudentTermRows(
      term.key,
      meta,
      sheetConfig,
      students.map((s) => ({ ...s, firstName: "", surname: "" })),
      results,
      examSubjects,
    );
    const completion = computeTermCompletion(term, meta, rows);
    return {
      key: term.key,
      labelEn: term.labelEn,
      labelGu: term.labelGu,
      role: term.role,
      maxMarks: term.maxMarks,
      internalMax: term.internalMax ?? 0,
      totalMax: term.totalMax,
      computerOutOf: Math.max(0, Number(term.computerOutOf) || 0) || undefined,
      marksDisplay: term.marksDisplay ?? ((term.internalMax ?? 0) > 0 ? "split" : "paper"),
      passMarks: resolveTermPassMarks(term),
      published: term.published,
      locked: term.locked,
      examDate: term.examDate,
      subjectScope: term.subjectScope === "computer" ? "computer" : "all",
      ...completion,
    };
  });
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "teacher", "clerk"]);
    const classId = request.nextUrl.searchParams.get("classId");
    const termParam = request.nextUrl.searchParams.get("term") as ExamTermKey | null;

    if (!classId) {
      return NextResponse.json({ error: "classId required" }, { status: 400 });
    }

    await assertTeacherMarksAccess(session, classId);
    await assertSupervisorClassAccess(session, classId);
    const allowedCodes = await teacherSubjectCodesForClass(session, classId);

    const schoolClass = await prisma.schoolClass.findFirst({
      where: { id: classId, schoolId: session.schoolId },
      include: {
        students: { where: { status: { not: "archived" } } },
      },
    });
    if (!schoolClass) return NextResponse.json({ error: "Class not found" }, { status: 404 });
    // Numeric roll order: 1, 2, 10 (Prisma string sort is lexical: 1, 10, 2)
    schoolClass.students.sort(
      (a, b) =>
        compareRollNumbers(a.rollNumber, b.rollNumber) ||
        a.surname.localeCompare(b.surname) ||
        a.firstName.localeCompare(b.firstName),
    );

    const { exam, sheetConfig } = await ensureClassExam(session.schoolId, schoolClass);
    const schoolRow = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { code: true, udiseCode: true },
    });
    const schoolCode = schoolRow?.code || schoolRow?.udiseCode || "";
    const meta = parseExamTermMeta(exam.termMeta);
    const results = await prisma.examResult.findMany({ where: { examId: exam.id } });
    const examRules = await loadSchoolExamRules(session.schoolId);

    const termStats = termStatsForExam(
      meta,
      sheetConfig,
      schoolClass.students,
      results,
      exam.subjects,
    );

    if (!termParam) {
      return NextResponse.json({
        schoolCode,
        class: {
          id: schoolClass.id,
          name: schoolClass.name,
          standard: schoolClass.standard,
          section: schoolClass.section,
          stream: schoolClass.stream,
          academicYear: schoolClass.academicYear,
          studentCount: schoolClass.students.length,
        },
        exam: { id: exam.id, isPublished: exam.isPublished },
        termMeta: meta,
        rules: examRules,
        termStats,
        subjects: filterByTeacherSubjects(sheetConfig.subjects, allowedCodes),
        editableSubjectCodes: allowedCodes,
      });
    }

    if (!isValidTermKey(termParam, meta)) {
      return NextResponse.json({ error: "Invalid or disabled exam term" }, { status: 400 });
    }

    const term = getTerm(meta, termParam);
    if (!term) {
      return NextResponse.json({ error: "Invalid or disabled exam term" }, { status: 400 });
    }
    const students = buildStudentTermRows(
      termParam,
      meta,
      sheetConfig,
      schoolClass.students,
      results,
      exam.subjects,
    );
    const completion = computeTermCompletion(term, meta, students);

    const visibleSubjects = filterByTeacherSubjects(
      filterSubjectsForTerm(
        sheetConfig.subjects.filter((s) => s.type === "numeric" || term.role === "final"),
        term,
        meta,
      ),
      allowedCodes,
    );
    const seatRows = await prisma.examSeatAssignment.findMany({
      where: { schoolId: session.schoolId, examId: exam.id, termKey: term.key },
      select: { studentId: true, seatNumber: true },
    });
    const seatByStudentId = new Map(seatRows.map((s) => [s.studentId, s.seatNumber]));

    const visibleStudents = await Promise.all(
      students.map(async (st) => {
        const combinedVal = (mark: (typeof st.subjectMarks)[number]) =>
          mark.isAbsent
            ? 0
            : mark.termValue == null && mark.internalValue == null
              ? null
              : Number(mark.termValue || 0) + Number(mark.internalValue || 0);
        const combinedMax = (mark: (typeof st.subjectMarks)[number]) =>
          mark.subjectType === "grade"
            ? 0
            : Math.max(0, Number(mark.paperMax) || 0) + Math.max(0, Number(mark.internalMax) || 0);

        const upperSummary = summarizeUpperPrimary404Term({
          schoolCode,
          standard: schoolClass.standard,
          session: upperPrimary404SessionForTerm(term),
          subjects: st.subjectMarks.map((mark) => ({
            code: mark.subjectCode,
            name: mark.subjectName,
            maxMarks: combinedMax(mark),
            marks: combinedVal(mark),
            isAbsent: mark.isAbsent,
          })),
        });
        const summary = upperSummary
          ? {
              obtained: upperSummary.obtained,
              max: upperSummary.max,
              percent: upperSummary.percent,
              grade: upperSummary.grade,
              result: upperSummary.result,
            }
          : summarizeTermMarks(st.subjectMarks, examRules, term.passMarks);
        const verifyToken = await createResultVerifyToken({
          schoolId: session.schoolId,
          examId: exam.id,
          studentId: st.studentId,
          termKey: term.key,
        });
        return {
          ...st,
          examSeatNumber: seatByStudentId.get(st.studentId) || null,
          verifyToken,
          subjectMarks: filterByTeacherSubjects(st.subjectMarks, allowedCodes).map(
            (mark) => {
              const totalMark = combinedVal(mark);
              return {
                ...mark,
                // App reads marksObtained. The entered mark is termValue (+ internalValue if split),
                // not the DB column which stays 0 until an annual total is saved.
                marks: totalMark,
                marksObtained: totalMark ?? 0,
                obtained: totalMark ?? 0,
              };
            },
          ),
          obtained: summary.obtained,
          max: summary.max,
          percent: summary.percent,
          percentage: summary.percent,
          grade: summary.grade,
          result: summary.result,
          resultStatus: summary.result,
        };
      }),
    );

    return NextResponse.json({
      schoolCode,
      class: {
        id: schoolClass.id,
        name: schoolClass.name,
        standard: schoolClass.standard,
        section: schoolClass.section,
        stream: schoolClass.stream,
        academicYear: schoolClass.academicYear,
      },
      exam: { id: exam.id, isPublished: exam.isPublished },
      term: {
        ...term,
        passMarks: resolveTermPassMarks(term, examRules),
      },
      termMeta: meta,
      rules: examRules,
      subjects: visibleSubjects,
      students: visibleStudents,
      completion,
      editable: !term.locked && !term.published && (allowedCodes === null || allowedCodes.length > 0),
      editableSubjectCodes: allowedCodes,
    });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Failed to load term marks" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "teacher", "clerk"]);
    const body = await request.json();
    const { action, examId, classId } = body;

    const exam = await prisma.exam.findFirst({
      where: { id: examId, schoolId: session.schoolId },
      include: { subjects: { orderBy: { sortOrder: "asc" } } },
    });
    if (!exam) return NextResponse.json({ error: "Exam not found" }, { status: 404 });

    const meta = parseExamTermMeta(exam.termMeta);

    if (action === "update_config") {
      if (!["school_admin", "clerk"].includes(session.role)) {
        return NextResponse.json({ error: "Only admin or clerk can change exam settings" }, { status: 403 });
      }

      let next: ExamTermMeta;
      if (Array.isArray(body.templateTerms) && body.templateTerms.length) {
        next = metaFromTemplateTerms(body.templateTerms);
      } else if (Array.isArray(body.termsList) && body.termsList.length) {
        next = metaFromTemplateTerms(body.termsList);
      } else {
        const midCount = Math.max(1, Math.min(12, Number(body.midExamCount) || 2));
        next = defaultExamTermMeta(midCount);
        const patchMap = body.terms || {};
        next.terms = next.terms.map((term) => {
          const p = patchMap[term.key];
          if (!p) return term;
          const maxMarks =
            p.maxMarks != null ? Number(p.maxMarks) : term.maxMarks;
          const internalMax =
            p.internalMax != null
              ? Number(p.internalMax)
              : term.internalMax ?? 0;
          return {
            ...term,
            maxMarks,
            internalMax,
            totalMax:
              p.totalMax != null
                ? Number(p.totalMax)
                : maxMarks + internalMax,
            examDate: p.examDate !== undefined ? p.examDate || null : term.examDate,
            labelEn: p.labelEn ? String(p.labelEn) : term.labelEn,
            labelGu: p.labelGu ? String(p.labelGu) : term.labelGu,
            published: getTerm(meta, term.key)?.published ?? term.published,
            publishedAt: getTerm(meta, term.key)?.publishedAt ?? term.publishedAt,
            locked: getTerm(meta, term.key)?.locked ?? term.locked,
          };
        });
        next.midExamCount = next.terms.filter((t) => t.role === "component").length;
      }

      // Preserve publish state and termAttendance from previous by key
      next.terms = next.terms.map((term) => {
        const prev = getTerm(meta, term.key);
        if (!prev) return term;
        return {
          ...term,
          published: prev.published,
          publishedAt: prev.publishedAt,
          locked: prev.locked,
          examDate: term.examDate ?? prev.examDate,
        };
      });
      if (meta.termAttendance) {
        next.termAttendance = meta.termAttendance;
      }

      await prisma.exam.update({
        where: { id: examId },
        data: { termMeta: serializeExamTermMeta(next) },
      });
      return NextResponse.json({ success: true, termMeta: next });
    }

    if (action === "save_marks") {
      const termKey = body.term as ExamTermKey;
      if (!isValidTermKey(termKey, meta)) {
        return NextResponse.json({ error: "Invalid term" }, { status: 400 });
      }
      const term = getTerm(meta, termKey);
      if (!term) return NextResponse.json({ error: "Invalid term" }, { status: 400 });
      if (term.locked || term.published) {
        return NextResponse.json({ error: "This exam term is locked. Unpublish to edit marks." }, { status: 400 });
      }

      const schoolClass = await prisma.schoolClass.findFirst({
        where: { id: classId, schoolId: session.schoolId },
      });
      if (!schoolClass) return NextResponse.json({ error: "Class not found" }, { status: 404 });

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

      const sheetConfig = await getClassMarksSheetConfig(
        classId,
        schoolClass.standard,
        schoolClass.stream,
        session.schoolId,
      );
      let saved = 0;
      const markEdits: { studentId: string; studentLabel: string; line: string }[] = [];

      for (const st of body.students || []) {
        for (const sub of st.subjectMarks || []) {
          const markSub = sub as Record<string, unknown>;
          const def = sheetConfig.subjects.find(
            (s) => s.code === String(sub.subjectCode || markSub.subjectCode || ""),
          );
          if (!def) continue;
          if (!termAllowsSubject(term, meta, def.code, def.name)) continue;
          if (allowedSet && !allowedSet.has(def.code.toUpperCase())) continue;
          const examSub =
            exam.subjects.find((s) => s.code === def.code) ||
            exam.subjects.find((s) => s.name === def.name);
          if (!examSub) continue;

          const existing = await prisma.examResult.findUnique({
            where: {
              examId_subjectId_studentId: {
                examId,
                subjectId: examSub.id,
                studentId: st.studentId,
              },
            },
          });

          const termData = parseTermRemarks(existing?.remarks);
          let marksObtained = existing?.marksObtained ?? 0;
          let remarks: import("@/lib/results/marks-sheet-config").MarksSheetTermData = {
            ...termData,
            scores: { ...(termData.scores || {}) },
            internalScores: { ...(termData.internalScores || {}) },
          };

          const internalMax = resolveTermInternalMax(term);
          // COMP is a normal subject — same paper/internal max as other subjects
          const entryMax =
            (term.marksDisplay === "total"
              ? Math.max(
                  0,
                  Number(term.totalMax) ||
                    (Number(term.maxMarks) || 0) +
                      (Number(term.internalMax) || 0),
                )
              : term.maxMarks) || 0;
          const paperRaw = pickSubjectMarkField(markSub, TERM_PAPER_MARK_KEYS);
          const internalRaw = pickSubjectMarkField(markSub, TERM_INTERNAL_MARK_KEYS);
          const absentProvided =
            Object.prototype.hasOwnProperty.call(markSub, "isAbsent") ||
            Object.prototype.hasOwnProperty.call(markSub, "absent");
          let isAbsent = absentProvided
            ? Boolean(markSub.isAbsent ?? markSub.absent)
            : readTermAbsent(term, remarks);
          if (!absentProvided && (paperRaw != null || internalRaw != null)) {
            isAbsent = false;
          }
          const beforeAbsent = readTermAbsent(term, termData);

          if (def.type !== "grade" && isAbsent) {
            const cleared = writeTermScore(term, remarks, null);
            remarks = cleared.termData;
            if (term.role === "final") marksObtained = 0;
            remarks = writeTermInternalScore(term, remarks, null);
            remarks = writeTermAbsent(term, remarks, true);
          } else if (def.type === "grade") {
            if (sub.letterGrade != null) remarks.letterGrade = sub.letterGrade || null;
          } else if (term.role === "final") {
            remarks = writeTermAbsent(term, remarks, false);
            if (paperRaw !== undefined) {
              const annual = clampTermMarks(
                { ...term, maxMarks: entryMax },
                paperRaw,
              );
              if (annual != null) marksObtained = annual;
            }
            if (!termShowsInternalSplit(term)) {
              // Paper-only / total: keep combined value as paper; drop legacy internal
              // so the next GET does not double-count folded 80+20 rows.
              if (paperRaw !== undefined) {
                remarks = writeTermInternalScore(term, remarks, null);
              }
            } else if (internalRaw !== undefined && internalMax > 0) {
              const internal = clampTermMarks(
                { ...term, maxMarks: internalMax },
                internalRaw,
              );
              remarks = writeTermInternalScore(term, remarks, internal);
            }
          } else {
            remarks = writeTermAbsent(term, remarks, false);
            if (paperRaw !== undefined) {
              const val = clampTermMarks({ ...term, maxMarks: entryMax }, paperRaw);
              const written = writeTermScore(term, remarks, val);
              remarks = written.termData;
            }
            if (!termShowsInternalSplit(term)) {
              if (paperRaw !== undefined) {
                remarks = writeTermInternalScore(term, remarks, null);
              }
            } else if (internalRaw !== undefined && internalMax > 0) {
              const internal = clampTermMarks(
                { ...term, maxMarks: internalMax },
                internalRaw,
              );
              remarks = writeTermInternalScore(term, remarks, internal);
            }
          }

          const rowAbsent = term.role === "final" ? isAbsent : existing?.isAbsent ?? false;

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
              marksObtained,
              achievementMarks: existing?.achievementMarks ?? 0,
              graceMarks: existing?.graceMarks ?? 0,
              remarks: serializeTermRemarks(remarks),
              grade: existing?.grade ?? null,
              isAbsent: rowAbsent,
            },
            update: {
              marksObtained,
              remarks: serializeTermRemarks(remarks),
              isAbsent: rowAbsent,
            },
          });
          if (beforeAbsent !== isAbsent && def.type !== "grade") {
            markEdits.push({
              studentId: st.studentId,
              studentLabel: "",
              line: `${examSub.name}: ${beforeAbsent ? "Absent" : "Present"} → ${isAbsent ? "Absent" : "Present"}`,
            });
          }
          const line = beforeAbsent !== isAbsent && def.type !== "grade"
            ? null
            : describeMarkChange(
            examSub.name,
            existing
              ? {
                  marksObtained: existing.marksObtained,
                  isAbsent: existing.isAbsent,
                  graceMarks: existing.graceMarks,
                  achievementMarks: existing.achievementMarks,
                  remarks: existing.remarks,
                }
              : null,
            {
              marksObtained,
              isAbsent: rowAbsent,
              graceMarks: existing?.graceMarks ?? 0,
              achievementMarks: existing?.achievementMarks ?? 0,
              remarks: serializeTermRemarks(remarks),
            },
          );
          if (line) markEdits.push({ studentId: st.studentId, studentLabel: "", line });
          saved++;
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

      return NextResponse.json({ success: true, saved });
    }

    if (action === "publish_term") {
      const termKey = body.term as ExamTermKey;
      if (!isValidTermKey(termKey, meta)) {
        return NextResponse.json({ error: "Invalid term" }, { status: 400 });
      }
      const next: ExamTermMeta = {
        ...meta,
        terms: meta.terms.map((t) =>
          t.key === termKey
            ? {
                ...t,
                published: true,
                publishedAt: new Date().toISOString(),
                locked: true,
              }
            : t,
        ),
      };
      await prisma.exam.update({
        where: { id: examId },
        data: { termMeta: serializeExamTermMeta(next) },
      });
      if (termKey === "final" || getTerm(meta, termKey)?.role === "final") {
        await prisma.exam.update({
          where: { id: examId },
          data: { isPublished: true, publishedAt: new Date() },
        });
      }
      return NextResponse.json({ success: true, termMeta: next });
    }

    if (action === "unpublish_term") {
      const termKey = body.term as ExamTermKey;
      if (!isValidTermKey(termKey, meta)) {
        return NextResponse.json({ error: "Invalid term" }, { status: 400 });
      }
      const next: ExamTermMeta = {
        ...meta,
        terms: meta.terms.map((t) =>
          t.key === termKey
            ? {
                ...t,
                published: false,
                publishedAt: null,
                locked: false,
              }
            : t,
        ),
      };
      await prisma.exam.update({
        where: { id: examId },
        data: { termMeta: serializeExamTermMeta(next) },
      });
      if (termKey === "final" || getTerm(meta, termKey)?.role === "final") {
        await prisma.exam.update({
          where: { id: examId },
          data: { isPublished: false, publishedAt: null },
        });
      }
      return NextResponse.json({ success: true, termMeta: next });
    }

    if (action === "lock_term") {
      const termKey = body.term as ExamTermKey;
      if (!isValidTermKey(termKey, meta)) {
        return NextResponse.json({ error: "Invalid term" }, { status: 400 });
      }
      const next: ExamTermMeta = {
        ...meta,
        terms: meta.terms.map((t) =>
          t.key === termKey ? { ...t, locked: Boolean(body.locked) } : t,
        ),
      };
      await prisma.exam.update({
        where: { id: examId },
        data: { termMeta: serializeExamTermMeta(next) },
      });
      return NextResponse.json({ success: true, termMeta: next });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
