"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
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
import { useSchoolFeatures } from "@/components/school/use-school-features";
import {
  isPragatiResultStandard,
  shouldUsePragatiPatrakResult,
  type PragatiExamTermScope,
} from "@/lib/results/pragati-patrak";
import { CERTIFICATE_PACK_BRANDS } from "@/lib/certificates/school-brand";
import { SCHOOL_LOGO_URL } from "@/lib/school-assets";
import { usePragatiLayout } from "@/components/results/pragati-layout-editor";
import { SONGADH_HS_SCHOOL_CODE } from "@/lib/results/exam-terms";

type PrintCard = ResultCardData & {
  hasMarks?: boolean;
  subjects: PragatiPatrakCardData["subjects"];
};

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

  const canPrint = visibleTermData
    ? isHigherSecondaryTermPrint && visibleTermData.students.length > 0
    : printCards.length > 0;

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
  // School 24261004404: પરિણામમાં મૂળભૂત રીતે ફક્ત પ્રથમ સત્ર જ રહે.
  // દ્વિતીય / બંને જો user જાતે પસંદ કરે તો જ દેખાય.
  const effectivePragatiSem: PragatiExamTermScope =
    selectedSem ||
    (effectiveSchoolCode === "24261004404"
      ? "sem1"
      : hasLoadedSem2
        ? "all"
        : hasLoadedSem1
          ? "sem1"
          : "all");

  const packBrand =
    CERTIFICATE_PACK_BRANDS[effectiveSchoolCode] ||
    CERTIFICATE_PACK_BRANDS["24261004403"];

  const pragatiCards: PragatiPatrakCardData[] = printCards.map((c) => ({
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

      {!visibleTermData && isAll && printCards.length > 1 && (
        <div className="no-print mb-4 rounded-xl border border-pink-200 bg-pink-50 px-4 py-3 text-sm text-pink-900">
          <strong>
            {t("results.printAllHint", { count: printCards.length })}
          </strong>
          <p className="text-xs mt-1 text-pink-700">
            {t("results.printAllHintDetail")}
          </p>
        </div>
      )}

      {visibleTermData && isAll && visibleTermData.students.length > 1 && (
        <div className="no-print mb-4 rounded-xl border border-pink-200 bg-pink-50 px-4 py-3 text-sm text-pink-900">
          <strong>
            {t("results.printAllHint", {
              count: visibleTermData.students.length,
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
          <p>{t("results.noStudentsToPrint")}</p>
          <p className="text-sm mt-2">{t("results.noStudentsToPrintHint")}</p>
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
            data={visibleTermData}
            orientation={orientation}
          />
        </div>
      ) : usePragatiPatrak ? (
        <>
          {printCards.some((c) => !c.hasMarks) && (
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
          {printCards.some((c) => !c.hasMarks) && (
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
                cards={printCards}
                orientation={orientation}
              />
            </div>
          ) : (
            <div className="result-print-bundle">
              {printCards.length === 1 ? (
                <AnnualResultCard data={printCards[0]} />
              ) : (
                <AnnualResultCards cards={printCards} />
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
