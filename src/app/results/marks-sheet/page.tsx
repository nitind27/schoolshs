"use client";

import { Spinner, PageLoader } from "@/components/ui/loader";
import { useCallback, useEffect, useMemo, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Printer, Save, Search, X } from "lucide-react";
import { studentFullNameGu } from "@/lib/student-names";
import { Button } from "@/components/ui/button";
import {
  CertificateFilters,
  type CertFilters,
} from "@/components/certificates/certificate-filters";
import {
  ClassMarksSheetView,
  type MarksSheetStudent,
} from "@/components/results/class-marks-sheet";
import type { MarksSheetConfig } from "@/lib/results/marks-sheet-config";
import { useT } from "@/i18n/locale-provider";
import { DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";

type LoadedData = {
  class: {
    id: string;
    name: string;
    standard: string;
    section: string;
    stream?: string | null;
    academicYear: string;
  };
  schoolCode?: string;
  exam: { id: string; isPublished: boolean };
  config: MarksSheetConfig;
  students: MarksSheetStudent[];
};

export default function MarksSheetPage() {
  return (
    <Suspense>
      <MarksSheetContent />
    </Suspense>
  );
}

function MarksSheetContent() {
  const searchParams = useSearchParams();
  const t = useT();
  const [filters, setFilters] = useState<CertFilters>({
    classId: searchParams.get("classId") || "",
    standard: "",
    section: "",
    academicYear: DEFAULT_ACADEMIC_YEAR,
    studentId: "",
    month: "1",
    year: String(new Date().getFullYear()),
  });
  const [data, setData] = useState<LoadedData | null>(null);
  const [students, setStudents] = useState<MarksSheetStudent[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveOk, setSaveOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Student display filter (rank/save hamesha full class par j) */
  const [studentQuery, setStudentQuery] = useState("");
  const [resultFilter, setResultFilter] = useState<"all" | "pass" | "fail">(
    "all",
  );

  const visibleStudentIds = useMemo<Set<string> | null>(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q && resultFilter === "all") return null;
    const ids = new Set<string>();
    for (const st of students) {
      const res = st.computed?.footer?.result || "";
      const isFail = res.includes("નાપાસ");
      if (resultFilter === "pass" && isFail) continue;
      if (resultFilter === "fail" && !isFail) continue;
      if (q) {
        const gu = studentFullNameGu(st).toLowerCase();
        const en =
          `${st.surname || ""} ${st.firstName || ""} ${st.middleName || ""}`.toLowerCase();
        const hit =
          gu.includes(q) ||
          en.includes(q) ||
          String(st.rollNumber || "").includes(q) ||
          String(st.grNumber || "").toLowerCase().includes(q);
        if (!hit) continue;
      }
      ids.add(st.id);
    }
    return ids;
  }, [students, studentQuery, resultFilter]);

  const passFailCounts = useMemo(() => {
    let pass = 0;
    let fail = 0;
    for (const st of students) {
      if ((st.computed?.footer?.result || "").includes("નાપાસ")) fail += 1;
      else pass += 1;
    }
    return { pass, fail };
  }, [students]);

  const load = useCallback(async () => {
    if (!filters.classId) {
      setError(t("results.marksSheetSelectClass"));
      return;
    }
    setLoading(true);
    setError(null);
    setSaveOk(false);
    try {
      const res = await fetch(
        `/api/results/marks-sheet?classId=${filters.classId}`,
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load");
      setData(json);
      setStudents(json.students || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
      setData(null);
      setStudents([]);
    } finally {
      setLoading(false);
    }
  }, [filters.classId, t]);

  useEffect(() => {
    if (filters.classId) load();
  }, [filters.classId, load]);

  const save = async () => {
    if (!data?.exam?.id || !data.class.id) return;
    setSaving(true);
    setError(null);
    setSaveOk(false);
    try {
      const payload = {
        examId: data.exam.id,
        classId: data.class.id,
        students: students.map((st) => ({
          studentId: st.id,
          passNumber: st.passNumber,
          attendancePresent: st.attendancePresent,
          attendanceTotal: st.attendanceTotal,
          finalTotal: st.finalTotal,
          percentage: st.percentage,
          result: st.computed.footer.result || "પાસ",
          subjectInputs: st.subjectInputs.map((s) => ({
            subjectCode: s.subject.code,
            first: s.first,
            second: s.second,
            third: s.third,
            scores: s.scores,
            internalScores: s.internalScores,
            internal: s.internal,
            annual: s.annual,
            achievement: s.achievement,
            special: s.special,
            grace: s.grace,
            letterGrade: s.letterGrade,
          })),
        })),
      };
      const res = await fetch("/api/results/marks-sheet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Save failed");
      setSaveOk(true);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/results">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" />
              {t("results.backToResults")}
            </Button>
          </Link>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {t("results.marksSheetTitle")}
            </h1>
            <p className="text-sm text-slate-500">
              {t("results.marksSheetSubtitle")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            disabled={!students.length}
          >
            <Printer className="h-4 w-4" />
            {t("results.print")}
          </Button>
          <Button
            size="sm"
            onClick={save}
            disabled={!students.length || saving || data?.exam?.isPublished}
          >
            {saving ? <Spinner size="sm" /> : <Save className="h-4 w-4" />}
            {t("results.save")}
          </Button>
        </div>
      </div>

      <div className="no-print">
        <CertificateFilters
          value={filters}
          onChange={setFilters}
          onLoad={load}
        />
      </div>

      {error && (
        <div className="no-print rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {saveOk && (
        <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {t("results.marksSaved")}
        </div>
      )}
      {data?.exam?.isPublished && (
        <div className="no-print rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {t("results.marksSheetPublishedHint")}
        </div>
      )}

      {/* ── Student filter toolbar (display only) ── */}
      {!loading && students.length > 0 && data && (
        <div className="no-print rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 to-blue-50/60 p-3 shadow-sm sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#16264a]">
              વિદ્યાર્થી ફિલ્ટર
            </p>
            <span className="rounded-full bg-[#16264a] px-2.5 py-0.5 text-[11px] font-bold text-white">
              {visibleStudentIds ? visibleStudentIds.size : students.length}/
              {students.length} દેખાય છે
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="નામ / રોલ / GR નંબર શોધો…"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 text-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              />
              {studentQuery && (
                <button
                  type="button"
                  onClick={() => setStudentQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: "all", label: "બધા", count: students.length },
                  { id: "pass", label: "પાસ", count: passFailCounts.pass },
                  { id: "fail", label: "નાપાસ", count: passFailCounts.fail },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setResultFilter(f.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    resultFilter === f.id
                      ? "bg-[#16264a] text-white shadow"
                      : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700"
                  }`}
                >
                  {f.label}
                  <span
                    className={`rounded-full px-1.5 text-[10px] font-black tabular-nums ${
                      resultFilter === f.id
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {f.count}
                  </span>
                </button>
              ))}
            </div>
            {visibleStudentIds && (
              <button
                type="button"
                onClick={() => {
                  setStudentQuery("");
                  setResultFilter("all");
                }}
                className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
              >
                બધા બતાવો
              </button>
            )}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            ફિલ્ટર ફક્ત સ્ક્રીન/પ્રિન્ટ પર દેખાતા વિદ્યાર્થીઓ માટે છે — ક્રમ
            (rank) અને સેવ હંમેશા આખા વર્ગ પર જ ગણાશે.
          </p>
          {visibleStudentIds && visibleStudentIds.size === 0 && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              કોઈ વિદ્યાર્થી મળ્યો નહીં — શોધ અથવા ફિલ્ટર બદલો.
            </p>
          )}
        </div>
      )}

      {loading ? (
        <PageLoader />
      ) : students.length > 0 && data ? (
        <div className="print-area marks-sheet-print bg-white p-2 md:p-4">
          <ClassMarksSheetView
            students={students}
            config={data.config}
            standard={data.class.standard}
            section={data.class.section}
            schoolCode={data.schoolCode}
            editable={!data.exam.isPublished}
            onStudentsChange={setStudents}
            visibleStudentIds={visibleStudentIds}
          />
        </div>
      ) : (
        !loading && (
          <p className="no-print text-center text-slate-500 py-16">
            {t("results.marksSheetEmpty")}
          </p>
        )
      )}

      <style jsx global>{`
        @media print {
          html,
          body {
            width: 210mm !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            /* Keep self-hosted Gujarati face — visibility:hidden breaks Indic matras (રુ→રૂ) */
            font-family: var(--font-noto-gujarati), "Noto Sans Gujarati",
              "Nirmala UI", Shruti, sans-serif !important;
            font-synthesis: none !important;
            letter-spacing: 0 !important;
          }
          .print-area {
            position: relative !important;
            left: auto !important;
            top: auto !important;
            width: 100% !important;
            max-width: 200mm !important;
            margin: 0 auto !important;
            border: none !important;
            padding: 0 !important;
            box-shadow: none !important;
            background: #fff !important;
            font-family: var(--font-noto-gujarati), "Noto Sans Gujarati",
              "Nirmala UI", Shruti, sans-serif !important;
            font-synthesis: none !important;
            letter-spacing: 0 !important;
          }
          .no-print {
            display: none !important;
          }
          aside,
          nav,
          header,
          footer,
          .sidebar,
          [data-sidebar] {
            display: none !important;
          }
          main {
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            max-width: none !important;
          }
          .lg\\:pl-\\[260px\\] {
            padding-left: 0 !important;
          }
        }
        @page {
          size: A4 portrait;
          margin: 5mm 5mm;
        }
      `}</style>
    </div>
  );
}
