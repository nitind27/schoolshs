"use client";

import { useEffect, useMemo, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trophy,
  XCircle,
} from "lucide-react";
import { CertificatePrintShell } from "@/components/certificates/certificate-print-shell";
import {
  AnnualResultCard,
  AnnualResultCards,
  type ResultCardData,
} from "@/components/results/annual-result-card";
import {
  HigherSecondaryMidResultCards,
  type HigherSecondaryTermPrintData,
} from "@/components/results/higher-secondary-mid-result-card";
import {
  SongadhPragatiPatrakCard,
  SongadhPragatiPatrakCards,
  type PragatiPatrakCardData,
} from "@/components/results/songadh-pragati-patrak";
import { SongadhSecondaryAnnualCards } from "@/components/results/songadh-secondary-annual-card";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/locale-provider";
import { studentFullNameGu } from "@/lib/student-names";
import { requiredMarksForTotal } from "@/lib/results/exam-rules";
import { useSchoolFeatures } from "@/components/school/use-school-features";
import {
  buildPragatiSubjectRows,
  combineTheoryInternal,
  isPragatiResultStandard,
  pragatiSessionTotals,
  shouldUsePragatiPatrakResult,
  type PragatiExamTermScope,
} from "@/lib/results/pragati-patrak";
import { CERTIFICATE_PACK_BRANDS } from "@/lib/certificates/school-brand";
import { SCHOOL_LOGO_URL } from "@/lib/school-assets";
import { usePragatiLayout } from "@/components/results/pragati-layout-editor";
import { SONGADH_HS_SCHOOL_CODE } from "@/lib/results/exam-terms";

type PrintCard = ResultCardData & {
  hasMarks?: boolean;
  resultStatus?: "pass" | "fail" | "pending" | null;
  subjects: PragatiPatrakCardData["subjects"];
};

type ResultStatus = "pass" | "fail" | "pending";
type StatusFilter = "all" | ResultStatus;
type SortMode = "roll" | "rank" | "percent" | "total" | "name" | "gr";

const GUJ_DIGIT_MAP: Record<string, string> = {
  "૦": "0", "૧": "1", "૨": "2", "૩": "3", "૪": "4",
  "૫": "5", "૬": "6", "૭": "7", "૮": "8", "૯": "9",
};

/** Search mate Gujarati anko ne Latin ma fervi ne compare karo */
function latinDigits(value: string): string {
  return value.replace(/[૦-૯]/g, (d) => GUJ_DIGIT_MAP[d] ?? d);
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

type CardFilterInfo = {
  status: ResultStatus;
  percentage: number | null;
  total: number;
  rank: number | null;
  gr: string;
  roll: string;
  nameGu: string;
  nameEn: string;
  gender: string;
};

function cardFilterInfo(card: PrintCard): CardFilterInfo {
  const st = card.student as PrintCard["student"] & {
    gender?: string | null;
    category?: string | null;
  };
  const rc = card.reportCard;
  let status: ResultStatus = "pending";
  if (
    card.resultStatus === "pass" ||
    card.resultStatus === "fail" ||
    card.resultStatus === "pending"
  ) {
    // Backend (builder) no authoritative status — filter mate aaj final chhe
    status = card.resultStatus;
  } else if (card.hasMarks) {
    // Junna payload mate fallback: subject-wise pass/fail
    let evaluated = false;
    let failed = false;
    for (const s of card.subjects || []) {
      const max = Number(s.maxMarks || 0);
      if (max <= 0) continue;
      const got = s.finalMarks ?? s.marksObtained;
      if (s.isAbsent) { evaluated = true; failed = true; break; }
      if (got == null) continue;
      evaluated = true;
      const subjPass = (s as { passMarks?: number | null }).passMarks;
      const passNeed =
        subjPass != null && Number(subjPass) > 0
          ? Number(subjPass)
          : requiredMarksForTotal(max);
      if (Number(got) < passNeed) { failed = true; break; }
    }
    if (evaluated) {
      status = failed ? "fail" : "pass";
    } else {
      const resultText = String(rc?.result || "");
      if (resultText.includes("નાપાસ") || /fail/i.test(resultText)) {
        status = "fail";
      } else if (resultText.includes("પાસ") || /pass/i.test(resultText)) {
        status = "pass";
      }
    }
  }
  return {
    status,
    percentage:
      card.totals?.percentage ??
      (rc?.percentage != null ? Number(rc.percentage) : null),
    total: card.totals?.totalFinal ?? (rc?.totalMarks != null ? Number(rc.totalMarks) : 0),
    rank: rc?.rank != null && Number(rc.rank) > 0 ? Number(rc.rank) : null,
    gr: String(st.grNumber || ""),
    roll: String(st.rollNumber || ""),
    nameGu: studentFullNameGu(st),
    nameEn: `${st.surname || ""} ${st.firstName || ""} ${st.middleName || ""}`.trim(),
    gender: String(st.gender || "").trim().toLowerCase(),
  };
}

function PrintInner() {
  const t = useT();
  const params = useSearchParams();
  const { letterhead, ready: featuresReady } = useSchoolFeatures();
  const examId = params.get("examId") || "";
  const studentId = params.get("studentId") || "";
  const classId = params.get("classId") || "";
  const termKey = params.get("term") || "";
  const urlSemRaw = (params.get("sem") || "").trim().toLowerCase();
  const initialSelectedSem: PragatiExamTermScope | "" =
    urlSemRaw === "sem1" || urlSemRaw === "sem2" || urlSemRaw === "all"
      ? urlSemRaw
      : termKey === "mid1"
        ? "sem1"
        : termKey === "mid2" || termKey === "final"
          ? "sem2"
          : "";
  const mode = params.get("mode") || (studentId ? "particular" : "all");
  const [cards, setCards] = useState<PrintCard[]>([]);
  const [selectedSem, setSelectedSem] =
    useState<PragatiExamTermScope | "">(initialSelectedSem);
  const [schoolCode, setSchoolCode] = useState<string>("");
  const [termPrintData, setTermPrintData] =
    useState<HigherSecondaryTermPrintData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [orientation, setOrientation] = useState<"portrait" | "landscape">(
    "landscape",
  );
  const [orientationTouched, setOrientationTouched] = useState(false);

  // ── Student filters (search / pass-fail / rank / sort / % / gender) ──
  const [filterQuery, setFilterQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortBy, setSortBy] = useState<SortMode>("roll");
  const [topRank, setTopRank] = useState<0 | 3 | 5 | 10>(0);
  const [percentBand, setPercentBand] = useState<
    "all" | "90" | "75" | "60" | "45" | "below45"
  >("all");
  const [genderFilter, setGenderFilter] = useState<"all" | "boys" | "girls">(
    "all",
  );

  const isParticular = mode === "particular" && !!studentId;
  const isAll = mode === "all" || (!studentId && mode !== "particular");

  const featureCode = (letterhead?.code || letterhead?.udiseCode || "").trim();
  const effectiveSchoolCode = schoolCode || featureCode;
  const pragatiLayout = usePragatiLayout(effectiveSchoolCode);

  useEffect(() => {
    if (!examId && !classId) return;
    if (!featuresReady) return;

    const loadTermPrint = async (resolvedClassId: string, term: string) => {
      const response = await fetch(
        `/api/results/term-marks?classId=${encodeURIComponent(resolvedClassId)}&term=${encodeURIComponent(term)}`,
        { cache: "no-store" },
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Failed to load term result");
      }
      setCards([]);
      setTermPrintData(payload as HigherSecondaryTermPrintData);
    };

    const loadPrint = async (resolvedExamId: string) => {
      const q = new URLSearchParams({ examId: resolvedExamId });
      if (isParticular && studentId) q.set("studentId", studentId);
      if (classId) q.set("classId", classId);
      if (termKey) q.set("term", termKey);
      if (selectedSem) q.set("sem", selectedSem);

      const r = await fetch(`/api/results/print?${q}`, { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Failed to load");

      const code = String(d.school?.code || d.school?.udiseCode || "").trim();
      if (code) setSchoolCode(code);

      const std = String(d.exam?.standard || "").replace(/^0+/, "");
      const resolvedClassId =
        classId ||
        (d.cards?.[0]?.student as { classId?: string } | undefined)?.classId ||
        "";

      // Std 11–12 mid-term 3-up cards (Songadh physical format + other HS)
      if (std === "11" || std === "12") {
        if (termKey && resolvedClassId) {
          await loadTermPrint(resolvedClassId, termKey);
          return;
        }
        let meta = d.exam?.termMeta;
        if (typeof meta === "string") {
          try {
            meta = JSON.parse(meta);
          } catch {
            meta = null;
          }
        }
        const firstComp = Array.isArray(meta?.terms)
          ? meta.terms.find(
              (item: { role?: string; key?: string }) =>
                item?.role === "component",
            )
          : null;
        if (resolvedClassId && firstComp?.key) {
          await loadTermPrint(resolvedClassId, firstComp.key);
          return;
        }
      }

      const mapped: PrintCard[] = (d.cards || []).map((c: PrintCard) => ({
        student: c.student,
        verifyToken: c.verifyToken,
        exam: d.exam,
        reportCard: c.reportCard,
        subjects: c.subjects,
        totals: c.totals,
        hasMarks: c.hasMarks,
        resultStatus: c.resultStatus ?? null,
      }));
      setTermPrintData(null);
      setCards(mapped);
    };

    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      void (async () => {
        try {
          let resolvedExamId = examId;
          if (!resolvedExamId && classId) {
            const sess = await fetch("/api/results/class-overview", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "ensure_session", classId }),
            }).then((r) => r.json());
            resolvedExamId = sess.exam?.id;
          }
          if (!resolvedExamId) throw new Error(t("results.noExamSession"));
          setTermPrintData(null);
          await loadPrint(resolvedExamId);
        } catch (e: unknown) {
          setError(e instanceof Error ? e.message : "Failed to load");
        } finally {
          setLoading(false);
        }
      })();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    examId,
    studentId,
    classId,
    termKey,
    selectedSem,
    mode,
    isParticular,
    t,
    featuresReady,
    featureCode,
  ]);

  const printCards = isParticular
    ? cards.filter((c) => (c.student as { id?: string }).id === studentId)
    : cards;

  const printStandard =
    printCards[0]?.student.standard ||
    (printCards[0]?.exam as { standard?: string } | undefined)?.standard ||
    termPrintData?.class.standard ||
    "";

  const usePragatiPatrak =
    shouldUsePragatiPatrakResult(
      effectiveSchoolCode,
      letterhead?.udiseCode,
      printStandard,
    ) &&
    printCards.length > 0 &&
    printCards.every((c) =>
      isPragatiResultStandard(c.student.standard || printStandard),
    );

  const visibleTermData = termPrintData
    ? {
        ...termPrintData,
        students: isParticular
          ? termPrintData.students.filter(
              (student) => student.studentId === studentId,
            )
          : termPrintData.students,
      }
    : null;

  const studentName = visibleTermData?.students[0]
    ? studentFullNameGu(visibleTermData.students[0])
    : printCards[0]
      ? studentFullNameGu(printCards[0].student)
      : "";

  const pageTitle = visibleTermData
    ? `${visibleTermData.term.labelGu} — ધોરણ ${visibleTermData.class.standard} (${visibleTermData.students.length})`
    : usePragatiPatrak
      ? `પ્રગતિપત્રક · ધો. ${printStandard || "1-8"} (${printCards.length})`
      : isParticular
        ? t("results.printParticularTitle", { name: studentName })
        : t("results.printAllTitle", { count: printCards.length });

  const isSongadhSecondaryPrint =
    !usePragatiPatrak &&
    effectiveSchoolCode === SONGADH_HS_SCHOOL_CODE &&
    printCards.length > 0 &&
    printCards.every((card) =>
      ["9", "10"].includes(
        String(card.student.standard || "").replace(/^0+/, ""),
      ),
    );

  const isStandard9Print =
    !usePragatiPatrak &&
    !isSongadhSecondaryPrint &&
    printCards.length > 0 &&
    printCards.every((card) => String(card.student.standard || "") === "9");

  const isHigherSecondaryTermPrint = Boolean(
    visibleTermData &&
      ["11", "12"].includes(
        String(visibleTermData.class.standard || "").replace(/^0+/, ""),
      ) &&
      (visibleTermData.term.role === "component" ||
        effectiveSchoolCode === SONGADH_HS_SCHOOL_CODE),
  );

  const defaultLandscape =
    isHigherSecondaryTermPrint || isSongadhSecondaryPrint || isStandard9Print;

  useEffect(() => {
    if (orientationTouched || loading) return;
    setOrientation(defaultLandscape ? "landscape" : "portrait");
  }, [defaultLandscape, orientationTouched, loading]);

  const useLandscape = orientation === "landscape";

  // ── Filters: select karela students j dekhashe ane print thashe ──
  const filtersActive =
    filterQuery.trim() !== "" ||
    statusFilter !== "all" ||
    sortBy !== "roll" ||
    topRank !== 0 ||
    percentBand !== "all" ||
    genderFilter !== "all";

  const resetFilters = () => {
    setFilterQuery("");
    setStatusFilter("all");
    setSortBy("roll");
    setTopRank(0);
    setPercentBand("all");
    setGenderFilter("all");
  };

  const cardInfoById = useMemo(() => {
    const map = new Map<string, CardFilterInfo>();
    // Pragati card je satra (sem1/sem2/all) batave chhe, filter no pass/fail
    // pan e j scope no hovo joie — nahi to Pass filter ma sem-fail dekhay.
    const hasSem1 = printCards.some((c) =>
      c.subjects.some((s) => {
        const sub = s as PragatiPatrakCardData["subjects"][number];
        return Boolean(sub.first != null || sub.theory1 != null || sub.internal1 != null || sub.absent1);
      }),
    );
    const hasSem2 = printCards.some((c) =>
      c.subjects.some((s) => {
        const sub = s as PragatiPatrakCardData["subjects"][number];
        return Boolean(sub.second != null || sub.theory2 != null || sub.internal2 != null || sub.absent2);
      }),
    );
    const pragatiSemForFilter: PragatiExamTermScope =
      selectedSem ||
      (effectiveSchoolCode === "24261004403" ||
      effectiveSchoolCode === "24261004404"
        ? "sem1"
        : hasSem2
          ? "all"
          : hasSem1
            ? "sem1"
            : "all");

    for (const c of printCards) {
      const id = (c.student as { id?: string }).id || "";
      if (!id) continue;
      const base = cardFilterInfo(c);
      if (!usePragatiPatrak) {
        map.set(id, base);
        continue;
      }
      const inputs = c.subjects.map((s) => {
        const ex = s as PragatiPatrakCardData["subjects"][number];
        const first =
          combineTheoryInternal(ex.theory1, ex.internal1) ?? ex.first ?? null;
        const second =
          combineTheoryInternal(ex.theory2, ex.internal2) ?? ex.second ?? null;
        return {
          name: s.name,
          code: (s as { code?: string | null }).code ?? null,
          maxMarks: s.maxMarks,
          first,
          second,
          absent1: Boolean(ex.absent1),
          absent2: Boolean(ex.absent2),
          obtained: s.finalMarks ?? s.marksObtained,
          letterGrade: ex.letterGrade ?? null,
        };
      });
      const rows = buildPragatiSubjectRows(inputs, {
        schoolCode: effectiveSchoolCode,
        standard: c.student.standard,
        examTerm: pragatiSemForFilter,
      });
      const colKey =
        pragatiSemForFilter === "sem1"
          ? "sem1"
          : pragatiSemForFilter === "sem2"
            ? "sem2"
            : "annual";
      const tot = pragatiSessionTotals(
        rows,
        colKey,
        effectiveSchoolCode,
        c.student.standard,
      );
      const fallbackSem1 = pragatiSessionTotals(
        rows,
        "sem1",
        effectiveSchoolCode,
        c.student.standard,
      );
      const activeTot =
        tot.percentage != null ? tot : pragatiSemForFilter === "all" ? fallbackSem1 : tot;
      const lbl = activeTot.result;
      map.set(id, {
        ...base,
        status: !c.hasMarks || activeTot.percentage == null
          ? "pending"
          : lbl === "પાસ"
            ? "pass"
            : "fail",
        percentage: activeTot.percentage ?? base.percentage,
        total: activeTot.percentage != null ? activeTot.obtained : base.total,
      });
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printCards, usePragatiPatrak, selectedSem, effectiveSchoolCode]);

  const percentBandOk = (pct: number | null): boolean => {
    if (percentBand === "all") return true;
    if (pct == null) return false;
    if (percentBand === "below45") return pct < 45;
    return pct >= Number(percentBand);
  };

  const genderOk = (gender: string): boolean => {
    if (genderFilter === "all") return true;
    if (gender === "male") return genderFilter === "boys";
    if (gender === "female") return genderFilter === "girls";
    return true; // gender khabar na hoy to filter na laagu karo
  };

  const displayCards = useMemo(() => {
    const q = latinDigits(filterQuery.trim().toLowerCase());
    const infoOf = (c: PrintCard) =>
      cardInfoById.get((c.student as { id?: string }).id || "");
    const list = printCards.filter((c) => {
      const info = infoOf(c);
      if (!info) return true;
      if (statusFilter !== "all" && info.status !== statusFilter) return false;
      if (topRank > 0 && (info.rank == null || info.rank > topRank)) return false;
      if (!percentBandOk(info.percentage)) return false;
      if (!genderOk(info.gender)) return false;
      if (q) {
        const hay = latinDigits(
          `${info.nameGu} ${info.nameEn} ${info.gr} ${info.roll}`.toLowerCase(),
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const sorted = [...list];
    switch (sortBy) {
      case "rank":
        sorted.sort(
          (a, b) =>
            (infoOf(a)?.rank ?? 999999) - (infoOf(b)?.rank ?? 999999) ||
            compareText(infoOf(a)?.roll || "", infoOf(b)?.roll || ""),
        );
        break;
      case "percent":
        sorted.sort(
          (a, b) => (infoOf(b)?.percentage ?? -1) - (infoOf(a)?.percentage ?? -1),
        );
        break;
      case "total":
        sorted.sort((a, b) => (infoOf(b)?.total ?? 0) - (infoOf(a)?.total ?? 0));
        break;
      case "name":
        sorted.sort((a, b) =>
          compareText(infoOf(a)?.nameGu || "", infoOf(b)?.nameGu || ""),
        );
        break;
      case "gr":
        sorted.sort((a, b) => compareText(infoOf(a)?.gr || "", infoOf(b)?.gr || ""));
        break;
      default:
        sorted.sort((a, b) =>
          compareText(infoOf(a)?.roll || "", infoOf(b)?.roll || ""),
        );
    }
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printCards, cardInfoById, filterQuery, statusFilter, topRank, percentBand, genderFilter, sortBy]);

  type TermStudentRow = HigherSecondaryTermPrintData["students"][number];
  const termInfoOf = (s: TermStudentRow) => {
    const extra = s as TermStudentRow & {
      percentage?: number | null;
      obtained?: number | null;
      result?: string | null;
      gender?: string | null;
    };
    const resultRaw = String(extra.result || "").toLowerCase();
    const status: ResultStatus =
      resultRaw === "pass" ? "pass" : resultRaw === "fail" ? "fail" : "pending";
    return {
      status,
      percentage: extra.percentage ?? null,
      total: Number(extra.obtained ?? 0),
      gr: String(s.grNumber || ""),
      roll: String(s.rollNumber || ""),
      nameGu: studentFullNameGu(s),
      nameEn: `${s.surname || ""} ${s.firstName || ""} ${s.middleName || ""}`.trim(),
      gender: String(extra.gender || "").toLowerCase(),
    };
  };

  const termRankById = useMemo(() => {
    const map = new Map<string, number>();
    if (!visibleTermData) return map;
    const passed = visibleTermData.students
      .map((s) => ({ id: s.studentId, total: termInfoOf(s).total, status: termInfoOf(s).status }))
      .filter((x) => x.status === "pass")
      .sort((a, b) => b.total - a.total);
    let rank = 1;
    passed.forEach((x, i) => {
      if (i > 0 && x.total !== passed[i - 1]!.total) rank = i + 1;
      map.set(x.id, rank);
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleTermData]);

  const displayTermStudents = useMemo(() => {
    if (!visibleTermData) return [] as TermStudentRow[];
    const q = latinDigits(filterQuery.trim().toLowerCase());
    const list = visibleTermData.students.filter((s) => {
      const info = termInfoOf(s);
      if (statusFilter !== "all" && info.status !== statusFilter) return false;
      if (topRank > 0) {
        const r = termRankById.get(s.studentId);
        if (r == null || r > topRank) return false;
      }
      if (!percentBandOk(info.percentage)) return false;
      if (!genderOk(info.gender)) return false;
      if (q) {
        const hay = latinDigits(
          `${info.nameGu} ${info.nameEn} ${info.gr} ${info.roll}`.toLowerCase(),
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const sorted = [...list];
    switch (sortBy) {
      case "rank":
        sorted.sort(
          (a, b) =>
            (termRankById.get(a.studentId) ?? 999999) -
              (termRankById.get(b.studentId) ?? 999999) ||
            compareText(String(a.rollNumber || ""), String(b.rollNumber || "")),
        );
        break;
      case "percent":
        sorted.sort(
          (a, b) => (termInfoOf(b).percentage ?? -1) - (termInfoOf(a).percentage ?? -1),
        );
        break;
      case "total":
        sorted.sort((a, b) => termInfoOf(b).total - termInfoOf(a).total);
        break;
      case "name":
        sorted.sort((a, b) => compareText(termInfoOf(a).nameGu, termInfoOf(b).nameGu));
        break;
      case "gr":
        sorted.sort((a, b) => compareText(termInfoOf(a).gr, termInfoOf(b).gr));
        break;
      default:
        sorted.sort((a, b) =>
          compareText(String(a.rollNumber || ""), String(b.rollNumber || "")),
        );
    }
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleTermData, filterQuery, statusFilter, topRank, percentBand, genderFilter, sortBy, termRankById]);

  const displayTermData: HigherSecondaryTermPrintData | null = visibleTermData
    ? { ...visibleTermData, students: displayTermStudents }
    : null;

  const isTermView = Boolean(visibleTermData && isHigherSecondaryTermPrint);
  const totalStudentCount = isTermView
    ? visibleTermData!.students.length
    : printCards.length;
  const shownStudentCount = isTermView
    ? displayTermStudents.length
    : displayCards.length;

  const statusCounts = useMemo(() => {
    const counts = { pass: 0, fail: 0, pending: 0 };
    if (isTermView && visibleTermData) {
      for (const s of visibleTermData.students) counts[termInfoOf(s).status] += 1;
    } else {
      for (const info of cardInfoById.values()) counts[info.status] += 1;
    }
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTermView, visibleTermData, cardInfoById]);

  const canPrint = visibleTermData
    ? isHigherSecondaryTermPrint && displayTermStudents.length > 0
    : displayCards.length > 0;

  const hasLoadedSem1 = printCards.some((c) =>
    c.subjects.some((s) => {
      const sub = s as PragatiPatrakCardData["subjects"][number];
      return Boolean(
        sub.first != null || sub.theory1 != null || sub.internal1 != null || sub.absent1,
      );
    }),
  );
  const hasLoadedSem2 = printCards.some((c) =>
    c.subjects.some((s) => {
      const sub = s as PragatiPatrakCardData["subjects"][number];
      return Boolean(
        sub.second != null || sub.theory2 != null || sub.internal2 != null || sub.absent2,
      );
    }),
  );
  // 24261004403 / 04404: પરિણામમાં મૂળભૂત રીતે ફક્ત પ્રથમ સત્ર જ રહે.
  // દ્વિતીય / બંને જો user જાતે પસંદ કરે તો જ દેખાય.
  const pragatiDefaultSem1 =
    effectiveSchoolCode === "24261004403" ||
    effectiveSchoolCode === "24261004404";
  const effectivePragatiSem: PragatiExamTermScope =
    selectedSem ||
    (pragatiDefaultSem1
      ? "sem1"
      : hasLoadedSem2
        ? "all"
        : hasLoadedSem1
          ? "sem1"
          : "all");

  const packBrand =
    CERTIFICATE_PACK_BRANDS[effectiveSchoolCode] ||
    CERTIFICATE_PACK_BRANDS["24261004403"];

  const pragatiCards: PragatiPatrakCardData[] = displayCards.map((c) => ({
    ...c,
    schoolCode: effectiveSchoolCode,
    examTerm: effectivePragatiSem,
    brand: {
      nameGu: packBrand.nameGu,
      sectionGu:
        effectiveSchoolCode === "24261004404"
          ? "પ્રાથમિક અને ઉચ્ચ પ્રાથમિક વિભાગ - સોનગઢ"
          : "પ્રાથમિક વિભાગ - સોનગઢ",
      diseCode: packBrand.diseCode || effectiveSchoolCode,
      logoPath: SCHOOL_LOGO_URL,
    },
  }));

  if (!examId && !classId) {
    return (
      <div className="p-8 text-center text-slate-500">
        {t("results.selectSessionToPrint")}
        <div className="mt-4">
          <Link href="/results">
            <Button variant="outline">{t("results.backToResults")}</Button>
          </Link>
        </div>
      </div>
    );
  }

  if (loading || !featuresReady) {
    return <div className="p-8">{t("common.loading")}</div>;
  }

  if (error) {
    return (
      <div className="p-8 text-center">
        <p className="text-red-600 mb-4">{error}</p>
        <Link href="/results">
          <Button variant="outline">{t("results.backToResults")}</Button>
        </Link>
      </div>
    );
  }

  return (
    <CertificatePrintShell
      title={pageTitle}
      canPrint={canPrint}
      landscape={useLandscape}
      printMargin={
        usePragatiPatrak ||
        isHigherSecondaryTermPrint ||
        isSongadhSecondaryPrint
          ? "0"
          : useLandscape
            ? "5mm"
            : undefined
      }
    >
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div>
          <p className="text-sm font-semibold text-slate-800">
            {t("results.printOrientation")}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {useLandscape
              ? t("results.printOrientationHintLandscape")
              : t("results.printOrientationHintPortrait")}
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
          <button
            type="button"
            onClick={() => {
              setOrientationTouched(true);
              setOrientation("portrait");
            }}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              orientation === "portrait"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-white"
            }`}
          >
            {t("results.printPortrait")}
          </button>
          <button
            type="button"
            onClick={() => {
              setOrientationTouched(true);
              setOrientation("landscape");
            }}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              orientation === "landscape"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-white"
            }`}
          >
            {t("results.printLandscape")}
          </button>
        </div>
      </div>

      {isAll && totalStudentCount > 1 && (
        <div className="no-print sticky top-2 z-30 mb-4 overflow-hidden rounded-xl border border-teal-200 bg-white shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-teal-700 to-emerald-700 px-4 py-2.5 text-white">
            <p className="flex items-center gap-2 text-sm font-bold">
              <SlidersHorizontal className="h-4 w-4" />
              વિદ્યાર્થી ફિલ્ટર • Student Filters
            </p>
            <p className="rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold tabular-nums">
              {shownStudentCount} / {totalStudentCount} વિદ્યાર્થી દેખાશે અને print થશે
            </p>
          </div>

          <div className="space-y-3 p-4">
            <div className="flex flex-col gap-2.5 md:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder="નામ (ગુજરાતી / English), GR નંબર અથવા રોલ નંબર શોધો..."
                  className="h-10 w-full rounded-xl border border-slate-300 pl-9 pr-8 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
                {filterQuery && (
                  <button
                    type="button"
                    onClick={() => setFilterQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 hover:text-slate-700"
                    aria-label="Clear search"
                  >
                    ✕
                  </button>
                )}
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortMode)}
                className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold"
                title="ગોઠવણી / Sort"
              >
                <option value="roll">ગોઠવણી: રોલ નંબર મુજબ</option>
                <option value="rank">ગોઠવણી: રેન્ક મુજબ (1, 2, 3...)</option>
                <option value="percent">ગોઠવણી: ટકાવારી વધુ → ઓછી</option>
                <option value="total">ગોઠવણી: કુલ ગુણ વધુ → ઓછા</option>
                <option value="name">ગોઠવણી: નામ A–Z</option>
                <option value="gr">ગોઠવણી: GR નંબર મુજબ</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-bold text-slate-500">પરિણામ:</span>
              {(
                [
                  { id: "all", label: `બધા (${totalStudentCount})`, cls: "bg-slate-900 text-white", idle: "bg-slate-100 text-slate-700 hover:bg-slate-200" },
                  { id: "pass", label: `પાસ (${statusCounts.pass})`, cls: "bg-emerald-600 text-white", idle: "bg-emerald-50 text-emerald-700 hover:bg-emerald-100" },
                  { id: "fail", label: `નાપાસ (${statusCounts.fail})`, cls: "bg-rose-600 text-white", idle: "bg-rose-50 text-rose-700 hover:bg-rose-100" },
                  { id: "pending", label: `બાકી (${statusCounts.pending})`, cls: "bg-amber-500 text-white", idle: "bg-amber-50 text-amber-700 hover:bg-amber-100" },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setStatusFilter(chip.id)}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                    statusFilter === chip.id ? chip.cls : chip.idle
                  }`}
                >
                  {chip.id === "pass" && <CheckCircle2 className="h-3.5 w-3.5" />}
                  {chip.id === "fail" && <XCircle className="h-3.5 w-3.5" />}
                  {chip.id === "pending" && <Clock className="h-3.5 w-3.5" />}
                  {chip.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500">
                  <Trophy className="h-3.5 w-3.5 text-amber-500" /> રેન્ક:
                </span>
                {(
                  [
                    { id: 0, label: "બધા" },
                    { id: 3, label: "Top 3" },
                    { id: 5, label: "Top 5" },
                    { id: 10, label: "Top 10" },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setTopRank(chip.id)}
                    className={`rounded-full px-2.5 py-1 text-xs font-bold transition-colors ${
                      topRank === chip.id
                        ? "bg-amber-500 text-white"
                        : "bg-amber-50 text-amber-700 hover:bg-amber-100"
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                ટકાવારી:
                <select
                  value={percentBand}
                  onChange={(e) =>
                    setPercentBand(e.target.value as typeof percentBand)
                  }
                  className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-slate-700"
                >
                  <option value="all">બધી</option>
                  <option value="90">90% કે વધુ</option>
                  <option value="75">75% કે વધુ</option>
                  <option value="60">60% કે વધુ</option>
                  <option value="45">45% કે વધુ</option>
                  <option value="below45">45% થી ઓછી</option>
                </select>
              </label>

              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-500">જાતિ:</span>
                {(
                  [
                    { id: "all", label: "બધા" },
                    { id: "boys", label: "કુમાર" },
                    { id: "girls", label: "કન્યા" },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setGenderFilter(chip.id)}
                    className={`rounded-full px-2.5 py-1 text-xs font-bold transition-colors ${
                      genderFilter === chip.id
                        ? "bg-indigo-600 text-white"
                        : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              {filtersActive && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="ml-auto inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  બધા ફિલ્ટર સાફ કરો
                </button>
              )}
            </div>

            {filtersActive && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-dashed border-slate-200 pt-2.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                  લાગુ ફિલ્ટર:
                </span>
                {filterQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => setFilterQuery("")}
                    className="rounded-full bg-teal-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-700"
                  >
                    શોધ: “{filterQuery.trim()}” ✕
                  </button>
                )}
                {statusFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90 ${
                      statusFilter === "pass"
                        ? "bg-emerald-600"
                        : statusFilter === "fail"
                          ? "bg-rose-600"
                          : "bg-amber-500"
                    }`}
                  >
                    {statusFilter === "pass" ? "પાસ" : statusFilter === "fail" ? "નાપાસ" : "બાકી"} ✕
                  </button>
                )}
                {topRank !== 0 && (
                  <button
                    type="button"
                    onClick={() => setTopRank(0)}
                    className="rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-600"
                  >
                    Top {topRank} રેન્ક ✕
                  </button>
                )}
                {percentBand !== "all" && (
                  <button
                    type="button"
                    onClick={() => setPercentBand("all")}
                    className="rounded-full bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-700"
                  >
                    ટકાવારી: {percentBand === "below45" ? "45% થી ઓછી" : `${percentBand}%+`} ✕
                  </button>
                )}
                {genderFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setGenderFilter("all")}
                    className="rounded-full bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700"
                  >
                    {genderFilter === "boys" ? "કુમાર" : "કન્યા"} ✕
                  </button>
                )}
                {sortBy !== "roll" && (
                  <button
                    type="button"
                    onClick={() => setSortBy("roll")}
                    className="rounded-full bg-slate-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-700"
                  >
                    ગોઠવણી:{" "}
                    {sortBy === "rank"
                      ? "રેન્ક"
                      : sortBy === "percent"
                        ? "ટકાવારી"
                        : sortBy === "total"
                          ? "કુલ ગુણ"
                          : sortBy === "name"
                            ? "નામ"
                            : "GR"}{" "}
                    ✕
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {usePragatiPatrak && (
        <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 shadow-sm">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              પરિણામમાં કઈ પરીક્ષાના ગુણ દર્શાવવા?
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              પ્રથમ પરીક્ષા પસંદ કરવાથી દ્વિતીય અને વર્ષાન્તે કોલમ ખાલી રહેશે (QR ચકાસણી સહિત).
            </p>
          </div>
          <div className="inline-flex flex-wrap rounded-lg border border-amber-300 bg-white p-0.5 gap-0.5">
            {(
              [
                { id: "sem1", label: "પ્રથમ પરીક્ષા (First)" },
                { id: "sem2", label: "દ્વિતીય પરીક્ષા (Second)" },
                { id: "all", label: "બંને સત્ર / વાર્ષિક (All)" },
              ] as const
            ).map((opt) => {
              const active = effectivePragatiSem === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedSem(opt.id)}
                  className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
                    active
                      ? "bg-amber-700 text-white shadow-sm"
                      : "text-slate-700 hover:bg-amber-50"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!visibleTermData && isAll && displayCards.length > 1 && (
        <div className="no-print mb-4 rounded-xl border border-pink-200 bg-pink-50 px-4 py-3 text-sm text-pink-900">
          <strong>
            {t("results.printAllHint", { count: displayCards.length })}
          </strong>
          <p className="text-xs mt-1 text-pink-700">
            {t("results.printAllHintDetail")}
          </p>
        </div>
      )}

      {visibleTermData && isAll && displayTermStudents.length > 1 && (
        <div className="no-print mb-4 rounded-xl border border-pink-200 bg-pink-50 px-4 py-3 text-sm text-pink-900">
          <strong>
            {t("results.printAllHint", {
              count: displayTermStudents.length,
            })}
          </strong>
          <p className="text-xs mt-1 text-pink-700">
            {useLandscape
              ? t("results.printOrientationHintLandscape")
              : t("results.printOrientationHintPortrait")}
          </p>
        </div>
      )}

      {!visibleTermData && isParticular && printCards.length === 1 && (
        <div className="no-print mb-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          {t("results.printParticularHint", { name: studentName })}
        </div>
      )}

      {visibleTermData && isParticular && visibleTermData.students.length === 1 && (
        <div className="no-print mb-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          {t("results.printParticularHint", { name: studentName })}
        </div>
      )}

      {!canPrint ? (
        <div className="no-print p-8 text-center text-slate-500">
          {filtersActive && totalStudentCount > 0 ? (
            <>
              <p className="font-semibold text-slate-700">
                ફિલ્ટર મુજબ કોઈ વિદ્યાર્થી મળ્યો નથી
              </p>
              <p className="text-sm mt-2">
                શોધ / Pass-Fail / Rank ફિલ્ટર બદલીને ફરી પ્રયત્ન કરો.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-4 w-4" />
                બધા ફિલ્ટર સાફ કરો
              </button>
            </>
          ) : (
            <>
              <p>{t("results.noStudentsToPrint")}</p>
              <p className="text-sm mt-2">{t("results.noStudentsToPrintHint")}</p>
            </>
          )}
          {classId && (
            <Link
              href={`/results/class/${classId}`}
              className="inline-block mt-4"
            >
              <Button variant="outline">{t("results.backToClass")}</Button>
            </Link>
          )}
        </div>
      ) : visibleTermData && isHigherSecondaryTermPrint ? (
        <div
          className={`result-print-bundle result-print-bundle-hs-mid ${
            useLandscape ? "hs-mid-bundle-landscape" : "hs-mid-bundle-portrait"
          }`}
        >
          <HigherSecondaryMidResultCards
            data={displayTermData ?? visibleTermData}
            orientation={orientation}
          />
        </div>
      ) : usePragatiPatrak ? (
        <>
          {displayCards.some((c) => !c.hasMarks) && (
            <div className="no-print mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {t("results.someMarksMissing")}
            </div>
          )}
          {usePragatiPatrak && isPragatiResultStandard(printStandard) ? (
            <p className="no-print mb-3 text-xs text-slate-500">
              પરિણામ (પ્રગતિપત્રક) · ધોરણ 1–8 · A4 Portrait · Scale 100% · Fit to
              page OFF
              {" · "}
              <Link
                href={`/results/exam-report/print?examId=${examId}&classId=${classId}${studentId ? `&studentId=${studentId}&mode=particular` : "&mode=all"}`}
                className="text-blue-600 underline"
              >
                પરીક્ષા અહેવાલ (અલગ)
              </Link>
            </p>
          ) : null}
          {pragatiLayout.editor}
          <div
            className="result-print-bundle result-print-bundle-pragati"
            style={pragatiLayout.style}
          >
            {pragatiCards.length === 1 ? (
              <SongadhPragatiPatrakCard data={pragatiCards[0]} />
            ) : (
              <SongadhPragatiPatrakCards cards={pragatiCards} />
            )}
          </div>
        </>
      ) : (
        <>
          {displayCards.some((c) => !c.hasMarks) && (
            <div className="no-print mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {t("results.someMarksMissing")}
            </div>
          )}
          {isSongadhSecondaryPrint ? (
            <div
              className={`result-print-bundle result-print-bundle-hs-mid ${
                useLandscape
                  ? "hs-mid-bundle-landscape"
                  : "hs-mid-bundle-portrait"
              }`}
            >
              <SongadhSecondaryAnnualCards
                cards={displayCards}
                orientation={orientation}
              />
            </div>
          ) : (
            <div className="result-print-bundle">
              {displayCards.length === 1 ? (
                <AnnualResultCard data={displayCards[0]} />
              ) : (
                <AnnualResultCards cards={displayCards} />
              )}
            </div>
          )}
        </>
      )}

      <style jsx global>{`
        .result-print-bundle-hs-mid {
          width: 100%;
          max-width: 100%;
          margin: 0 auto;
          overflow-x: auto;
          background: #e8ecf0;
          padding: 18px;
          border-radius: 14px;
          border: 1px solid #cbd5e1;
          box-sizing: border-box;
        }
        @media print {
          main.shell-main,
          main.shell-main > div,
          main > div {
            margin: 0 !important;
            padding: 0 !important;
            max-width: none !important;
          }
          .certificates-module {
            margin: 0 !important;
            padding: 0 !important;
          }
          .certificates-module > * {
            margin-top: 0 !important;
          }
          .print-area {
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
          }
          .print-area:has(.result-print-bundle-hs-mid),
          .result-print-bundle-hs-mid {
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            border-radius: 0 !important;
            background: #fff !important;
            overflow: visible !important;
          }
          .hs-mid-bundle-landscape {
            width: 297mm !important;
          }
          .hs-mid-bundle-portrait {
            width: 210mm !important;
          }
          .result-print-bundle-pragati,
          .result-print-bundle-pragati .pp-sheet {
            width: 210mm !important;
            margin: 0 !important;
          }
          .result-print-bundle .annual-result-card,
          .result-print-bundle .pp-sheet {
            page-break-after: always;
            break-after: page;
          }
          .result-print-bundle .std9-result-page {
            page-break-after: always;
            break-after: page;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .result-print-bundle .std9-result-page:last-child,
          .result-print-bundle .pp-sheet:last-child {
            page-break-after: auto;
            break-after: auto;
          }
          .result-print-bundle .std9-result-page > .annual-result-card {
            page-break-after: auto;
            break-after: auto;
          }
          .result-page {
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .result-front {
            page-break-after: always;
          }
        }
      `}</style>
    </CertificatePrintShell>
  );
}

export default function ResultsPrintPage() {
  return (
    <Suspense>
      <PrintInner />
    </Suspense>
  );
}
