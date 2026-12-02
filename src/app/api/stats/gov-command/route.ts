import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { buildClassWhere, buildStudentWhere } from "@/lib/dashboard-analytics";
import { normalizeGender } from "@/lib/gender-utils";
import { parseDaysJson } from "@/lib/attendance";
import { getSchoolYmd, schoolDateKey } from "@/lib/school-timezone";
import { getSupervisorClassIds, supervisorClassIdFilter } from "@/lib/supervisor-scope";
import { DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";

function stdOrder(std: string): number {
  const s = String(std || "").trim();
  if (/bal|બાલ/i.test(s)) return 0;
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : 99;
}

function normCategoryGroup(raw?: string | null): "gen" | "obc" | "sc" | "st" | "other" {
  const u = String(raw || "").trim().toUpperCase();
  if (u === "SC") return "sc";
  if (u === "ST") return "st";
  if (u === "OBC" || u === "SEBC") return "obc";
  if (u === "GENERAL" || u === "OPEN" || u === "EWS" || u === "GEN") return "gen";
  return "other";
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSchoolAuth();
    const schoolId = session.schoolId;
    const paramYear = request.nextUrl.searchParams.get("academicYear")?.trim() || undefined;

    const settings = await prisma.schoolSettings.findUnique({
      where: { schoolId },
      select: { schoolName: true, academicYear: true, tagline: true },
    });
    const academicYear = paramYear || settings?.academicYear || DEFAULT_ACADEMIC_YEAR;

    const supervisorIds = await getSupervisorClassIds(session);
    const supervisorFilter = supervisorClassIdFilter(supervisorIds);

    const studentWhere = buildStudentWhere(schoolId, { academicYear });
    const classWhere = buildClassWhere(schoolId, academicYear);
    if (supervisorFilter) {
      studentWhere.classId = supervisorFilter;
      classWhere.id = supervisorFilter;
    }

    const { year: todayYear, month: todayMonth, day: todayDay } = getSchoolYmd();
    const todayIso = schoolDateKey();

    // Batch DB reads (<=4 concurrent queries) so Hostinger's 12-connection pool is never saturated
    const [school, classes, students, activeTeachers] = await Promise.all([
      prisma.school
        .findUnique({
          where: { id: schoolId },
          select: {
            name: true,
            code: true,
            udiseCode: true,
            district: true,
            taluka: true,
            city: true,
            schoolType: true,
            boardAffiliation: true,
            principalName: true,
          },
        })
        .catch(() => null),
      prisma.schoolClass.findMany({
        where: classWhere,
        select: {
          id: true,
          name: true,
          standard: true,
          section: true,
          stream: true,
          classTeacher: { select: { firstName: true, lastName: true } },
        },
      }),
      prisma.student.findMany({
        where: studentWhere,
        select: {
          id: true,
          classId: true,
          standard: true,
          section: true,
          gender: true,
          category: true,
          penNumber: true,
          apaarId: true,
          childUid: true,
          aadhaarNumber: true,
          accountNumber: true,
          ifscCode: true,
          photoPath: true,
          status: true,
          admissionStatus: true,
          sscSeatNumber: true,
          hscSeatNumber: true,
          gsebFetchedAt: true,
        },
      }),
      prisma.user
        .findMany({
          where: { schoolId, isActive: true, role: "teacher" },
          select: {
            id: true,
            sessions: {
              where: { channel: "mobile", revokedAt: null },
              take: 1,
              select: { id: true },
            },
          },
        })
        .catch(async () => {
          const fallback = await prisma.user
            .findMany({
              where: { schoolId, isActive: true, role: "teacher" },
              select: { id: true },
            })
            .catch(() => []);
          return fallback.map((u) => ({ id: u.id, sessions: [] as Array<{ id: string }> }));
        }),
    ]);

    const [dailyBook, monthAttnRows, holidays, exams] = await Promise.all([
      prisma.dailyAttendanceBook
        .findFirst({
          where: { schoolId, dateIso: todayIso, academicYear },
          include: { rows: true },
        })
        .catch(() => null),
      prisma.studentAttendanceMonth
        .findMany({
          where: { schoolId, month: todayMonth, year: todayYear },
          select: { studentId: true, classId: true, daysJson: true },
        })
        .catch(() => []),
      prisma.holiday
        .findMany({
          where: { schoolId, date: { gte: todayIso } },
          orderBy: { date: "asc" },
          take: 4,
          select: { id: true, date: true, name: true, nameGu: true, type: true },
        })
        .catch(() => []),
      prisma.exam
        .findMany({
          where: { schoolId, academicYear },
          select: {
            id: true,
            name: true,
            standard: true,
            section: true,
            isPublished: true,
            _count: { select: { results: true } },
          },
          orderBy: { updatedAt: "desc" },
        })
        .catch(() => []),
    ]);

    const lcDelegate = (
      prisma as unknown as { studentLcDraft?: { count: (args: { where: { schoolId: string } }) => Promise<number> } }
    ).studentLcDraft;

    const [reportCards, grCount, lcDraftCount, recentChanges, voucherGroups] = await Promise.all([
      prisma.reportCard
        .findMany({
          where: {
            academicYear,
            student: { schoolId, status: { not: "archived" } },
          },
          select: {
            studentId: true,
            percentage: true,
            result: true,
            isPublished: true,
          },
        })
        .catch(() => []),
      prisma.generalRegisterEntry.count({ where: { schoolId } }).catch(() => 0),
      lcDelegate ? lcDelegate.count({ where: { schoolId } }).catch(() => 0) : Promise.resolve(0),
      prisma.changeLog
        .findMany({
          where: { schoolId },
          orderBy: { createdAt: "desc" },
          take: 8,
          select: {
            id: true,
            createdAt: true,
            actorName: true,
            actorRole: true,
            kind: true,
            action: true,
            targetLabel: true,
            summary: true,
          },
        })
        .catch(() => []),
      prisma.voucher
        .groupBy({
          by: ["auditStatus"],
          where: { schoolId },
          _count: { auditStatus: true },
        })
        .catch(() => [] as Array<{ auditStatus: string | null; _count: { auditStatus: number } }>),
    ]);

    let vouchersPending = 0;
    let vouchersVerified = 0;
    let vouchersTotal = 0;
    for (const vg of voucherGroups) {
      const cnt = vg._count.auditStatus || 0;
      vouchersTotal += cnt;
      if (vg.auditStatus === "pending") vouchersPending += cnt;
      else if (vg.auditStatus === "verified") vouchersVerified += cnt;
    }

    classes.sort(
      (a, b) =>
        stdOrder(a.standard) - stdOrder(b.standard) ||
        a.section.localeCompare(b.section),
    );

    const bookRowByClass = new Map(
      (dailyBook?.rows || [])
        .filter((r) => Boolean(r.classId))
        .map((r) => [r.classId!, r]),
    );

    // Map today's StudentAttendanceMonth mark per studentId
    const studentDayMark = new Map<string, { mark: string; classId: string | null }>();
    for (const row of monthAttnRows) {
      const days = parseDaysJson(row.daysJson);
      const mark = days[todayDay - 1];
      if (mark === "P" || mark === "A" || mark === "H") {
        studentDayMark.set(row.studentId, { mark, classId: row.classId });
      }
    }

    const studentsByClass = new Map<string, typeof students>();
    for (const st of students) {
      const cid = st.classId || `__std_${st.standard || ""}_${st.section || ""}`;
      const list = studentsByClass.get(cid) || [];
      list.push(st);
      studentsByClass.set(cid, list);
    }

    // UDISE+ Compliance
    let withPen = 0;
    let withApaar = 0;
    let withChildUid = 0;
    let withAadhaar = 0;
    let withBank = 0;
    let withPhoto = 0;
    let std10Total = 0;
    let std10SeatReady = 0;
    let std10GsebFetched = 0;
    let std12Total = 0;
    let std12SeatReady = 0;
    let std12GsebFetched = 0;

    for (const st of students) {
      if (st.penNumber?.trim()) withPen += 1;
      if (st.apaarId?.trim()) withApaar += 1;
      if (st.childUid?.trim()) withChildUid += 1;
      if (st.aadhaarNumber?.trim()) withAadhaar += 1;
      if (st.accountNumber?.trim() && st.ifscCode?.trim()) withBank += 1;
      if (st.photoPath?.trim()) withPhoto += 1;

      const cleanStd = String(st.standard || "").trim().replace(/^0+/, "");
      if (cleanStd === "10") {
        std10Total += 1;
        if (st.sscSeatNumber?.trim()) std10SeatReady += 1;
        if (st.gsebFetchedAt) std10GsebFetched += 1;
      } else if (cleanStd === "12") {
        std12Total += 1;
        if (st.hscSeatNumber?.trim()) std12SeatReady += 1;
        if (st.gsebFetchedAt) std12GsebFetched += 1;
      }
    }

    const totalStudents = students.length;
    const pct = (part: number, whole: number) =>
      whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;

    const overallReadinessPct = totalStudents
      ? Math.round(
          ((withPen + withApaar + withChildUid + withBank + withPhoto) /
            (totalStudents * 5)) *
            1000,
        ) / 10
      : 0;

    // Class-wise today's attendance + Enrollment Matrix per Standard
    let presentTotal = 0;
    let presentBoys = 0;
    let presentGirls = 0;
    let absentTotal = 0;
    let markedClassesCount = 0;
    const pendingClassList: Array<{
      id: string;
      name: string;
      standard: string;
      section: string;
      enrolled: number;
      teacherName: string;
    }> = [];

    const stdMatrixMap = new Map<
      string,
      {
        standard: string;
        classCount: number;
        boys: number;
        girls: number;
        other: number;
        total: number;
        gen: number;
        obc: number;
        sc: number;
        st: number;
        otherCat: number;
        todayPresent: number;
        penReady: number;
      }
    >();

    for (const cls of classes) {
      const clsStudents = studentsByClass.get(cls.id) || [];
      let cBoys = 0;
      let cGirls = 0;
      let cOther = 0;
      let mPresentBoys = 0;
      let mPresentGirls = 0;
      let mPresentTotal = 0;
      let mAbsentTotal = 0;
      let mMarkedStudents = 0;
      let clsPen = 0;

      const mat = stdMatrixMap.get(cls.standard) || {
        standard: cls.standard,
        classCount: 0,
        boys: 0,
        girls: 0,
        other: 0,
        total: 0,
        gen: 0,
        obc: 0,
        sc: 0,
        st: 0,
        otherCat: 0,
        todayPresent: 0,
        penReady: 0,
      };
      mat.classCount += 1;

      for (const st of clsStudents) {
        const g = normalizeGender(st.gender);
        if (g === "Male") cBoys += 1;
        else if (g === "Female") cGirls += 1;
        else cOther += 1;

        const cg = normCategoryGroup(st.category);
        mat[cg === "other" ? "otherCat" : cg] += 1;
        if (st.penNumber?.trim()) clsPen += 1;

        const dayEntry = studentDayMark.get(st.id);
        if (dayEntry) {
          mMarkedStudents += 1;
          if (dayEntry.mark === "P" || dayEntry.mark === "H") {
            mPresentTotal += 1;
            if (g === "Male") mPresentBoys += 1;
            else if (g === "Female") mPresentGirls += 1;
          } else if (dayEntry.mark === "A") {
            mAbsentTotal += 1;
          }
        }
      }

      const bRow = bookRowByClass.get(cls.id);
      const bookHasData = Boolean(
        bRow &&
          (bRow.presentBoys +
            bRow.presentGirls +
            bRow.absentBoys +
            bRow.absentGirls >
            0 ||
            bRow.teacherSign?.trim()),
      );

      const clsPresentBoys = bookHasData ? bRow!.presentBoys : mPresentBoys;
      const clsPresentGirls = bookHasData ? bRow!.presentGirls : mPresentGirls;
      const clsPresent = bookHasData
        ? bRow!.presentBoys + bRow!.presentGirls
        : mPresentTotal;
      const clsAbsent = bookHasData
        ? bRow!.absentBoys + bRow!.absentGirls
        : mAbsentTotal;
      const isMarked = bookHasData || mMarkedStudents > 0;

      if (isMarked) {
        markedClassesCount += 1;
        presentTotal += clsPresent;
        presentBoys += clsPresentBoys;
        presentGirls += clsPresentGirls;
        absentTotal += clsAbsent;
      } else if (clsStudents.length > 0) {
        pendingClassList.push({
          id: cls.id,
          name: cls.name,
          standard: cls.standard,
          section: cls.section,
          enrolled: clsStudents.length,
          teacherName: cls.classTeacher
            ? `${cls.classTeacher.firstName} ${cls.classTeacher.lastName}`.trim()
            : "",
        });
      }

      mat.boys += cBoys;
      mat.girls += cGirls;
      mat.other += cOther;
      mat.total += clsStudents.length;
      mat.todayPresent += isMarked ? clsPresent : 0;
      mat.penReady += clsPen;
      stdMatrixMap.set(cls.standard, mat);
    }

    // Unassigned students fallback in enrollment matrix
    for (const st of students) {
      if (st.classId && classes.some((c) => c.id === st.classId)) continue;
      const std = st.standard || "Other";
      const mat = stdMatrixMap.get(std) || {
        standard: std,
        classCount: 0,
        boys: 0,
        girls: 0,
        other: 0,
        total: 0,
        gen: 0,
        obc: 0,
        sc: 0,
        st: 0,
        otherCat: 0,
        todayPresent: 0,
        penReady: 0,
      };
      const g = normalizeGender(st.gender);
      if (g === "Male") mat.boys += 1;
      else if (g === "Female") mat.girls += 1;
      else mat.other += 1;
      const cg = normCategoryGroup(st.category);
      mat[cg === "other" ? "otherCat" : cg] += 1;
      mat.total += 1;
      if (st.penNumber?.trim()) mat.penReady += 1;
      stdMatrixMap.set(std, mat);
    }

    const enrollmentMatrix = Array.from(stdMatrixMap.values())
      .sort((a, b) => stdOrder(a.standard) - stdOrder(b.standard))
      .map((row) => ({
        ...row,
        todayPercent: pct(row.todayPresent, row.total),
        penPercent: pct(row.penReady, row.total),
      }));

    // Exam & ReportCard stats
    const rcPassed = reportCards.filter(
      (r) => r.result && /પાસ|pass|ઉપર/i.test(r.result) && !/નાપાસ|fail/i.test(r.result),
    ).length;
    const rcFailed = reportCards.filter(
      (r) => r.result && /નાપાસ|fail/i.test(r.result),
    ).length;
    const rcDecided = rcPassed + rcFailed;
    const rcPcts = reportCards
      .map((r) => r.percentage)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const rcAvgPct = rcPcts.length
      ? Math.round((rcPcts.reduce((s, v) => s + v, 0) / rcPcts.length) * 10) / 10
      : 0;

    // Pair classId onto exams for direct Result Release modal access
    const examList = exams.slice(0, 8).map((ex) => {
      const matchedCls = classes.find(
        (c) =>
          c.standard === (ex.standard || "") &&
          (!ex.section || c.section === ex.section),
      );
      return {
        examId: ex.id,
        classId: matchedCls?.id || null,
        name: ex.name,
        standard: ex.standard || "",
        section: ex.section || "",
        isPublished: ex.isPublished,
        marksCount: ex._count.results,
      };
    });

    const todayHoliday = holidays.find((h) => h.date === todayIso) || null;
    const mobileAppTeachersActive = activeTeachers.filter((u) => u.sessions.length > 0).length;

    return NextResponse.json({
      academicYear,
      todayIso,
      schoolIdentity: {
        name: settings?.schoolName || school?.name || "School",
        rawName: school?.name || "",
        code: school?.code || "",
        udiseCode: school?.udiseCode || school?.code || "",
        district: school?.district || "",
        taluka: school?.taluka || "",
        city: school?.city || "",
        schoolType: school?.schoolType || "",
        boardAffiliation: school?.boardAffiliation || "",
        principalName: school?.principalName || "",
        tagline: settings?.tagline || "",
        mobileAppTeachersActive,
        totalActiveTeachers: activeTeachers.length,
        todayHoliday,
      },
      todayAttendance: {
        enrolledTotal: totalStudents,
        presentTotal,
        presentBoys,
        presentGirls,
        absentTotal,
        presentPercent: pct(presentTotal, totalStudents),
        totalClasses: classes.length,
        markedClassesCount,
        pendingClassesCount: pendingClassList.length,
        pendingClassList: pendingClassList.slice(0, 8),
      },
      udiseCompliance: {
        total: totalStudents,
        withPen,
        missingPen: Math.max(0, totalStudents - withPen),
        withApaar,
        missingApaar: Math.max(0, totalStudents - withApaar),
        withChildUid,
        missingChildUid: Math.max(0, totalStudents - withChildUid),
        withAadhaar,
        withBank,
        missingBank: Math.max(0, totalStudents - withBank),
        withPhoto,
        missingPhoto: Math.max(0, totalStudents - withPhoto),
        overallReadinessPct,
      },
      enrollmentMatrix,
      academicsSummary: {
        totalExams: exams.length,
        publishedExams: exams.filter((e) => e.isPublished).length,
        reportCardsCount: reportCards.length,
        passed: rcPassed,
        failed: rcFailed,
        passPercent: pct(rcPassed, rcDecided),
        avgPercent: rcAvgPct,
        exams: examList,
        board: {
          std10Total,
          std10SeatReady,
          std10GsebFetched,
          std12Total,
          std12SeatReady,
          std12GsebFetched,
        },
      },
      governanceFeed: {
        grCount,
        lcDraftCount,
        upcomingHolidays: holidays,
        accounting: {
          vouchersTotal,
          vouchersPending,
          vouchersVerified,
        },
        recentChanges: recentChanges.map((c) => ({
          ...c,
          createdAt: c.createdAt.toISOString(),
        })),
      },
    });
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("[stats/gov-command GET]", e);
    return NextResponse.json({ error: "Failed to load command summary" }, { status: 500 });
  }
}
