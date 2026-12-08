import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireSchoolAuth, AuthError } from "@/lib/auth";
import {
  ensureClassExam,
  ensureComputerSubjectNumeric,
  getClassMarksSheetConfig,
  syncExamSubjects,
} from "@/lib/class-subjects";
import {
  componentTerms,
  finalTerm,
  getTerm,
  isComputerTerm,
  mergeExamTermIntoMeta,
  metaFromTemplateTerms,
  parseExamTermMeta,
  resolveExamPassingMarks,
  resolveExamSubjectMaxMarks,
  resolveTermPassMarks,
  serializeExamTermMeta,
  totalTermMaxFromMeta,
  type ExamTermDef,
  type ExamTermTemplateInput,
} from "@/lib/results/exam-terms";
import { DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";

/**
 * MariaDB driver-adapter upsert can open an interactive transaction and fail
 * with P2028 on some hosted pools. A plain update/create flow avoids that
 * transaction while preserving the same behavior.
 */
async function saveSchoolExamTemplate(
  schoolId: string,
  examTemplate: string,
): Promise<void> {
  const updated = await prisma.schoolSettings.updateMany({
    where: { schoolId },
    data: { examTemplate },
  });
  if (updated.count > 0) return;

  try {
    await prisma.schoolSettings.create({
      data: { schoolId, examTemplate },
    });
  } catch (error) {
    // A concurrent first save may have created the settings row.
    if ((error as { code?: string }).code !== "P2002") throw error;
    await prisma.schoolSettings.updateMany({
      where: { schoolId },
      data: { examTemplate },
    });
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk", "teacher"]);
    const academicYear =
      request.nextUrl.searchParams.get("academicYear") || DEFAULT_ACADEMIC_YEAR;

    const [classes, settings] = await Promise.all([
      prisma.schoolClass.findMany({
      where: { schoolId: session.schoolId, academicYear },
      orderBy: [{ standard: "asc" }, { section: "asc" }],
      select: {
        id: true,
        name: true,
        standard: true,
        section: true,
        stream: true,
        academicYear: true,
        _count: {
          select: {
            students: true,
            classSubjects: { where: { isActive: true } },
          },
        },
      },
      }),
      prisma.schoolSettings.findUnique({
        where: { schoolId: session.schoolId },
        select: { examTemplate: true },
      }),
    ]);

    const exams = await prisma.exam.findMany({
      where: {
        schoolId: session.schoolId,
        academicYear,
        examType: "Annual",
      },
      select: {
        id: true,
        standard: true,
        section: true,
        termMeta: true,
        isPublished: true,
      },
    });

    const examByClass = new Map(
      exams.map((e) => [`${e.standard}::${e.section}`, e]),
    );

    const rows = classes.map((c) => {
      const exam = examByClass.get(`${c.standard}::${c.section}`);
      const applied = Boolean(exam?.id);
      const meta = applied ? parseExamTermMeta(exam?.termMeta) : null;
      const comps = meta ? componentTerms(meta) : [];
      const generalComps = comps.filter((t) => t.subjectScope !== "computer");
      const fin = meta ? finalTerm(meta) : null;
      return {
        ...c,
        examId: exam?.id ?? null,
        isPublished: exam?.isPublished ?? false,
        midExamCount: generalComps.length,
        totalOutOf: meta ? totalTermMaxFromMeta(meta) : 0,
        subjectCount: c._count.classSubjects ?? 0,
        _count: { students: c._count.students },
        termsList: (meta?.terms ?? []).map((t) => ({
          key: t.key,
          labelEn: t.labelEn,
          labelGu: t.labelGu,
          totalMax: t.totalMax,
          maxMarks: t.maxMarks,
          internalMax: t.internalMax,
          marksDisplay: t.marksDisplay,
          passMarks: resolveTermPassMarks(t),
          role: t.role,
          subjectScope: t.subjectScope === "computer" ? "computer" : "all",
          createdById: t.createdById ?? null,
          createdByName: t.createdByName ?? null,
          createdAt: t.createdAt ?? null,
        })),
        terms: {
          mid1: generalComps[0]?.maxMarks ?? 50,
          mid2: generalComps[1]?.maxMarks ?? 50,
          mid3: generalComps[2]?.maxMarks ?? 50,
          final: fin?.maxMarks ?? 80,
          internal: fin?.internalMax ?? 20,
        },
      };
    });

    const savedTemplate = settings?.examTemplate
      ? parseExamTermMeta(settings.examTemplate).terms.map((term) => ({
          key: term.key,
          labelEn: term.labelEn,
          labelGu: term.labelGu,
          totalMax: term.totalMax,
          maxMarks: term.maxMarks,
          internalMax: term.internalMax ?? 0,
          marksDisplay: term.marksDisplay,
          passMarks: resolveTermPassMarks(term),
          role: term.role,
          subjectScope: term.subjectScope === "computer" ? "computer" : "all",
        }))
      : null;

    return NextResponse.json({
      classes: rows,
      academicYear,
      savedTemplate,
    });
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("GET /api/exams:", e);
    return NextResponse.json({ error: "Failed to load exams" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk"]);
    const body = await request.json();
    const { action } = body;

    if (
      action !== "apply" &&
      action !== "save_template" &&
      action !== "apply_exam" &&
      action !== "remove_term"
    ) {
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }

    if (action === "apply_exam") {
      return applySingleExam(session, body);
    }

    // Ek class na exam mathi juni alag Computer pariksha kadho.
    // Fakt computer-only term j kadhay — biji pariksha (mid/final) ahiya thi
    // kadhi shakati nathi. Nondhela guna remarks ma safe rahe chhe, fakt
    // pariksha list mathi gayab thay chhe (data delete thato nathi).
    if (action === "remove_term") {
      const examId = String(body.examId || "");
      const termKey = String(body.termKey || "");
      if (!examId || !termKey) {
        return NextResponse.json(
          { error: "examId and termKey required" },
          { status: 400 },
        );
      }
      const exam = await prisma.exam.findFirst({
        where: { id: examId, schoolId: session.schoolId },
      });
      if (!exam) {
        return NextResponse.json({ error: "Exam not found" }, { status: 404 });
      }
      const prev = parseExamTermMeta(exam.termMeta);
      const target = getTerm(prev, termKey);
      if (!target) {
        return NextResponse.json({ error: "Term not found" }, { status: 404 });
      }
      if (!isComputerTerm(target)) {
        return NextResponse.json(
          { error: "Only a Computer-only exam can be removed from here" },
          { status: 400 },
        );
      }
      const terms = prev.terms.filter((t) => t.key !== termKey);
      const next = {
        version: 2 as const,
        terms,
        midExamCount: terms.filter(
          (t) => t.role === "component" && t.subjectScope !== "computer",
        ).length,
        ...(prev.termAttendance
          ? { termAttendance: prev.termAttendance }
          : {}),
      };
      await prisma.exam.update({
        where: { id: exam.id },
        data: { termMeta: serializeExamTermMeta(next) },
      });
      return NextResponse.json({ success: true });
    }

    if (!Array.isArray(body.templateTerms) || !body.templateTerms.length) {
      return NextResponse.json({ error: "Add at least one exam in the template" }, { status: 400 });
    }

    const invalidSplit = body.templateTerms.find(
      (term: {
        totalMax?: unknown;
        maxMarks?: unknown;
        internalMax?: unknown;
      }) =>
        Math.max(0, Number(term.totalMax) || 0) !==
        Math.max(0, Number(term.maxMarks) || 0) +
          Math.max(0, Number(term.internalMax) || 0),
    );
    if (invalidSplit) {
      return NextResponse.json(
        { error: "Paper marks + Teacher/Internal marks must equal Total marks" },
        { status: 400 },
      );
    }

    // Need at least one non-computer exam (component or final role both accepted)
    const hasGeneralExam = body.templateTerms.some(
      (term: { role?: string; key?: string; subjectScope?: string }) =>
        term.subjectScope !== "computer",
    );
    if (!hasGeneralExam) {
      return NextResponse.json(
        { error: "Keep at least one exam that is not Computer-only" },
        { status: 400 },
      );
    }

    const base = metaFromTemplateTerms(body.templateTerms);
    const serializedTemplate = serializeExamTermMeta(base);

    if (action === "save_template") {
      await saveSchoolExamTemplate(session.schoolId, serializedTemplate);
      return NextResponse.json({
        success: true,
        totalOutOf: totalTermMaxFromMeta(base),
        termMeta: base,
      });
    }

    const classIds: string[] = Array.isArray(body.classIds) ? body.classIds : [];
    if (!classIds.length) {
      return NextResponse.json({ error: "Select at least one class" }, { status: 400 });
    }

    // Applying also keeps this as the latest school-wide saved template.
    await saveSchoolExamTemplate(session.schoolId, serializedTemplate);

    const classes = await prisma.schoolClass.findMany({
      where: { schoolId: session.schoolId, id: { in: classIds } },
    });
    const schoolRow = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { code: true, udiseCode: true },
    });
    const schoolCode = (schoolRow?.code || schoolRow?.udiseCode || "").trim();
    const upperPrimary404 = schoolCode === "24261004404";

    let applied = 0;
    for (const schoolClass of classes) {
      // COMP only for secondary / upper-primary — not 11–12.
      // Use per-exam max (100), never year-sum First+Second=200.
      await ensureComputerSubjectNumeric(schoolClass.id, {
        maxMarks: resolveExamSubjectMaxMarks(base) || 100,
        standard: schoolClass.standard,
      });

      const { exam } = await ensureClassExam(session.schoolId, schoolClass);
      const prev = parseExamTermMeta(exam.termMeta);

      const sourceTerms = upperPrimary404
        ? base.terms
            .filter((t) => t.subjectScope !== "computer")
            .slice(0, 2)
            .map((term, idx, arr) => ({
              ...term,
              key: idx === arr.length - 1 ? "final" : "mid1",
              role: (idx === arr.length - 1 ? "final" : "component") as ExamTermDef["role"],
              fieldKey: idx === arr.length - 1 ? "annual" : "mid1",
              maxMarks: term.totalMax || term.maxMarks || 100,
              internalMax: 0,
              totalMax: term.totalMax || term.maxMarks || 100,
              marksDisplay: "paper" as const,
            }))
        : base.terms;

      const nextTerms: ExamTermDef[] = sourceTerms.map((term) => {
        const older = getTerm(prev, term.key);
        return {
          ...term,
          published: older?.published ?? false,
          publishedAt: older?.publishedAt ?? null,
          locked: older?.locked ?? false,
          examDate: term.examDate ?? older?.examDate ?? null,
          createdById: older?.createdById ?? term.createdById ?? session.userId,
          createdByName: older?.createdByName ?? term.createdByName ?? session.name,
          createdAt: older?.createdAt ?? term.createdAt ?? new Date().toISOString(),
        };
      });

      const next = {
        version: 2 as const,
        terms: nextTerms,
        midExamCount: nextTerms.filter((t) => t.role === "component").length,
        ...(prev.termAttendance ? { termAttendance: prev.termAttendance } : {}),
      };

      const sheetCfg = await getClassMarksSheetConfig(
        schoolClass.id,
        schoolClass.standard,
        schoolClass.stream,
        session.schoolId,
      );
      const nextNumericMax = upperPrimary404
        ? Math.min(100, resolveExamSubjectMaxMarks(next) || 100)
        : resolveExamSubjectMaxMarks(next);
      await syncExamSubjects(exam.id, sheetCfg.subjects, nextNumericMax);

      await prisma.exam.update({
        where: { id: exam.id },
        data: {
          termMeta: serializeExamTermMeta(next),
          passingMarks: resolveExamPassingMarks(next),
          maxMarks: sheetCfg.subjects.reduce(
            (sum, s) =>
              sum + (s.type === "grade" ? 0 : s.maxMarks ?? nextNumericMax),
            0,
          ),
        },
      });
      applied++;
    }

    return NextResponse.json({
      success: true,
      applied,
      totalOutOf: totalTermMaxFromMeta(base),
      termMeta: base,
    });
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("PUT /api/exams:", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to apply exams" },
      { status: 500 },
    );
  }
}

function hasInvalidMarksSplit(term: {
  totalMax?: unknown;
  maxMarks?: unknown;
  internalMax?: unknown;
}) {
  return (
    Math.max(0, Number(term.totalMax) || 0) !==
    Math.max(0, Number(term.maxMarks) || 0) +
      Math.max(0, Number(term.internalMax) || 0)
  );
}

async function applySingleExam(
  session: { schoolId: string; userId: string; name: string },
  body: {
    classIds?: unknown;
    examTerm?: ExamTermTemplateInput;
  },
) {
  const schoolId = session.schoolId;
  const createdBy = { id: session.userId, name: session.name };
  const classIds: string[] = Array.isArray(body.classIds) ? body.classIds : [];
  if (!classIds.length) {
    return NextResponse.json({ error: "Select at least one class" }, { status: 400 });
  }

  const examTerm = body.examTerm;
  if (!examTerm || !String(examTerm.labelEn || "").trim()) {
    return NextResponse.json({ error: "Select an exam type" }, { status: 400 });
  }

  const internalMax = Math.max(0, Number(examTerm.internalMax) || 0);
  const marksDisplayRaw =
    examTerm.marksDisplay === "split" ||
    examTerm.marksDisplay === "total" ||
    examTerm.marksDisplay === "paper"
      ? examTerm.marksDisplay
      : undefined;
  const computerOutOf =
    examTerm.computerOutOf != null
      ? Math.max(0, Number(examTerm.computerOutOf) || 0)
      : undefined;
  const normalized: ExamTermTemplateInput = {
    key: examTerm.key,
    labelEn: String(examTerm.labelEn).trim(),
    labelGu: String(examTerm.labelGu || examTerm.labelEn).trim(),
    maxMarks: Math.max(0, Number(examTerm.maxMarks) || 0),
    internalMax,
    totalMax: Math.max(0, Number(examTerm.totalMax) || 0),
    marksDisplay: marksDisplayRaw ?? (internalMax > 0 ? "split" : "paper"),
    passMarks:
      examTerm.passMarks != null && Number.isFinite(Number(examTerm.passMarks))
        ? Math.max(0, Number(examTerm.passMarks))
        : undefined,
    computerOutOf: computerOutOf || undefined,
    role: examTerm.role === "final" ? "final" : "component",
    subjectScope: examTerm.subjectScope === "computer" ? "computer" : "all",
  };

  if (hasInvalidMarksSplit(normalized)) {
    return NextResponse.json(
      { error: "Paper marks + Teacher/Internal marks must equal Total marks" },
      { status: 400 },
    );
  }

  const classes = await prisma.schoolClass.findMany({
    where: { schoolId, id: { in: classIds } },
  });
  if (!classes.length) {
    return NextResponse.json({ error: "Select at least one class" }, { status: 400 });
  }

  const existingExams = await prisma.exam.findMany({
    where: {
      schoolId,
      examType: "Annual",
      OR: classes.map((schoolClass) => ({
        standard: schoolClass.standard,
        section: schoolClass.section,
        academicYear: schoolClass.academicYear,
      })),
    },
    select: { id: true, standard: true, section: true, academicYear: true, termMeta: true },
  });
  const examByClass = new Map(
    existingExams.map((exam) => [`${exam.standard}::${exam.section}::${exam.academicYear}`, exam]),
  );

  if (normalized.subjectScope === "computer") {
    const blocked = classes.filter((schoolClass) => {
      const existing = examByClass.get(
        `${schoolClass.standard}::${schoolClass.section}::${schoolClass.academicYear}`,
      );
      if (!existing) return true;
      const prev = parseExamTermMeta(existing.termMeta);
      const next = mergeExamTermIntoMeta(prev, normalized, {
        startFresh: false,
        createdBy,
      });
      return !next.terms.some((term) => term.subjectScope !== "computer");
    });
    if (blocked.length) {
      return NextResponse.json(
        { error: "Add a subject exam before a Computer-only exam" },
        { status: 400 },
      );
    }
  }

  const settings = await prisma.schoolSettings.findUnique({
    where: { schoolId },
    select: { examTemplate: true },
  });
  const catalog = settings?.examTemplate
    ? parseExamTermMeta(settings.examTemplate)
    : { version: 2 as const, terms: [], midExamCount: 0 };
  const nextCatalog = mergeExamTermIntoMeta(catalog, normalized, { createdBy });
  await saveSchoolExamTemplate(schoolId, serializeExamTermMeta(nextCatalog));

  const schoolRow = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { code: true, udiseCode: true },
  });
  const schoolCode = (schoolRow?.code || schoolRow?.udiseCode || "").trim();
  const upperPrimary404 = schoolCode === "24261004404";

  // 404: force paper-only /100 on create (ignore wizard 80+20 leftovers).
  const examTermForMerge: ExamTermTemplateInput = upperPrimary404
    ? {
        ...normalized,
        maxMarks: normalized.totalMax || normalized.maxMarks || 100,
        internalMax: 0,
        totalMax: normalized.totalMax || normalized.maxMarks || 100,
        marksDisplay: "paper",
      }
    : normalized;

  let applied = 0;
  for (const schoolClass of classes) {
    const existing = examByClass.get(
      `${schoolClass.standard}::${schoolClass.section}::${schoolClass.academicYear}`,
    );

    // COMP only for secondary / upper-primary — not 11–12
    await ensureComputerSubjectNumeric(schoolClass.id, {
      maxMarks:
        (upperPrimary404 ? 100 : examTermForMerge.totalMax) || 100,
      standard: schoolClass.standard,
    });

    const { exam } = await ensureClassExam(schoolId, schoolClass);
    const prev = parseExamTermMeta(exam.termMeta);
    // Never wipe 404 First+Second starter on first create — merge so the exam
    // created from /exams (with its pass marks) actually sticks on the class.
    const startFresh = !existing && !upperPrimary404;
    let next = mergeExamTermIntoMeta(prev, examTermForMerge, {
      startFresh,
      createdBy,
    });

    // Ensure the just-applied term keeps the pass marks typed on /exams.
    if (examTermForMerge.passMarks != null) {
      const applyKey =
        examTermForMerge.role === "final" || examTermForMerge.key === "final"
          ? "final"
          : examTermForMerge.key || next.terms[next.terms.length - 1]?.key;
      next = {
        ...next,
        terms: next.terms.map((term) => {
          if (term.key !== applyKey && !(applyKey === "final" && term.role === "final")) {
            return term;
          }
          const outOf =
            term.marksDisplay === "total"
              ? term.totalMax || term.maxMarks
              : term.maxMarks;
          return {
            ...term,
            passMarks: Math.min(
              Math.max(0, Number(examTermForMerge.passMarks) || 0),
              outOf || 100,
            ),
          };
        }),
      };
    }

    // 404 scheme is First + Second(final) only. A third "Final" used to demote
    // Second → component and make subject max look like /200. Collapse extras.
    if (upperPrimary404) {
      const generals = next.terms.filter((t) => t.subjectScope !== "computer");
      if (generals.length > 2) {
        const first =
          generals.find((t) => t.key === "mid1") ||
          generals.find((t) => t.role === "component") ||
          generals[0]!;
        const lastFinal =
          generals.find((t) => t.role === "final") ||
          generals[generals.length - 1]!;
        const incomingIsFinal =
          examTermForMerge.role === "final" || examTermForMerge.key === "final";
        next = {
          version: 2,
          terms: [
            {
              ...first,
              key: "mid1",
              role: "component",
              fieldKey: first.fieldKey || "mid1",
              maxMarks: first.totalMax || first.maxMarks || 100,
              internalMax: 0,
              totalMax: first.totalMax || first.maxMarks || 100,
              marksDisplay: "paper",
              passMarks:
                !incomingIsFinal && examTermForMerge.passMarks != null
                  ? Number(examTermForMerge.passMarks)
                  : first.passMarks,
            },
            {
              ...lastFinal,
              key: "final",
              role: "final",
              fieldKey: "annual",
              maxMarks: lastFinal.totalMax || lastFinal.maxMarks || 100,
              internalMax: 0,
              totalMax: lastFinal.totalMax || lastFinal.maxMarks || 100,
              marksDisplay: "paper",
              passMarks:
                incomingIsFinal && examTermForMerge.passMarks != null
                  ? Number(examTermForMerge.passMarks)
                  : lastFinal.passMarks,
            },
          ],
          midExamCount: 1,
          ...(next.termAttendance ? { termAttendance: next.termAttendance } : {}),
        };
      }
    }

    const sheetCfg = await getClassMarksSheetConfig(
      schoolClass.id,
      schoolClass.standard,
      schoolClass.stream,
      schoolId,
    );
    const finTerm = next.terms.find((t) => t.role === "final");
    const hasFinalScores = finTerm
      ? (await prisma.examResult.findMany({
          where: { examId: exam.id },
          select: { remarks: true },
        })).some((r) => {
          if (!r.remarks) return false;
          try {
            const p = JSON.parse(r.remarks) as { scores?: Record<string, unknown> };
            return p.scores?.[finTerm.key] != null || p.scores?.annual != null;
          } catch {
            return false;
          }
        })
      : false;
    const resolvedMax = resolveExamSubjectMaxMarks(next);
    const nextNumericMax = upperPrimary404
      ? Math.min(100, resolvedMax || 100)
      : normalized.role === "final" || !hasFinalScores
        ? examTermForMerge.totalMax || resolvedMax
        : resolvedMax;
    // Prefer the pass marks just set on /exams for this term; fall back to scheme.
    const appliedTerm =
      next.terms.find((t) =>
        examTermForMerge.role === "final" || examTermForMerge.key === "final"
          ? t.role === "final"
          : t.key === (examTermForMerge.key || t.key),
      ) || next.terms.find((t) => t.role === "final") || next.terms[0];
    const nextPassingMarks =
      appliedTerm?.passMarks ??
      examTermForMerge.passMarks ??
      resolveExamPassingMarks(next);
    await syncExamSubjects(exam.id, sheetCfg.subjects, nextNumericMax);

    await prisma.exam.update({
      where: { id: exam.id },
      data: {
        termMeta: serializeExamTermMeta(next),
        passingMarks: nextPassingMarks,
        maxMarks: sheetCfg.subjects.reduce(
          (sum, s) =>
            sum + (s.type === "grade" ? 0 : s.maxMarks ?? nextNumericMax),
          0,
        ),
      },
    });
    applied++;
  }

  return NextResponse.json({
    success: true,
    applied,
    totalOutOf: totalTermMaxFromMeta(nextCatalog),
    termMeta: nextCatalog,
  });
}
