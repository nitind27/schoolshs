"use client";

import { useState, useCallback, useEffect, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CertificatePrintShell } from "@/components/certificates/certificate-print-shell";
import { CertificateFilters } from "@/components/certificates/certificate-filters";
import {
  MonthlyAttendancePatrakView,
  PATRAK_EMPTY_ROWS_DEFAULT,
  PATRAK_EMPTY_ROWS_MAX,
  PATRAK_EMPTY_ROWS_MIN,
  PATRAK_REGISTER_ROWS_DEFAULT,
  PATRAK_REGISTER_ROWS_MAX,
  PATRAK_REGISTER_ROWS_MIN,
} from "@/components/certificates/monthly-attendance-patrak";
import { PatrakFontEditor } from "@/components/certificates/patrak-font-editor";
import {
  SAMPLE_PATRAK,
  SAMPLE_CLASS_REGISTER,
  SAMPLE_ADMISSIONS,
  SAMPLE_LEAVERS,
} from "@/lib/certificates/sample-data";
import type {
  MonthlyPatrakData,
  ClassRegisterRow,
  AdmissionReportRow,
  LeaverReportRow,
} from "@/lib/certificates/types";
import { defaultPatrakFonts, type PatrakFontKey } from "@/lib/certificates/patrak-fonts";
import { useSchoolFeatures } from "@/components/school/use-school-features";
import { useT } from "@/i18n/locale-provider";
import { DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";

const REGISTER_ROWS_OPTIONS = [30, 35, 40, 45, 50, 55, 60] as const;
const EMPTY_ROWS_OPTIONS = [0, 5, 10, 15, 20, 25, 30, 40] as const;

export type PatrakPrintMode = "attendance" | "blank";

function blankRegisterRows(rows: ClassRegisterRow[]): ClassRegisterRow[] {
  return rows.map((row) => ({
    ...row,
    attendance: Array(31).fill(null),
    monthTotal: "",
    prevTotal: "",
    cumulative: "",
  }));
}

function MonthlyAttendanceContent() {
  const t = useT();
  const searchParams = useSearchParams();
  const { letterhead } = useSchoolFeatures();
  const letterheadCode = (letterhead?.code || letterhead?.udiseCode || "").trim();
  const [filters, setFilters] = useState({
    classId: "", standard: "", section: "", academicYear: DEFAULT_ACADEMIC_YEAR,
    studentId: "", month: String(new Date().getMonth() + 1), year: String(new Date().getFullYear()),
  });
  const [source, setSource] = useState<"none" | "preview" | "live">("none");
  const [loadError, setLoadError] = useState("");
  const [patrak, setPatrak] = useState<MonthlyPatrakData | null>(null);
  const [registerRows, setRegisterRows] = useState<ClassRegisterRow[]>([]);
  const [admissions, setAdmissions] = useState<AdmissionReportRow[]>([]);
  const [leavers, setLeavers] = useState<LeaverReportRow[]>([]);
  const [printMode, setPrintMode] = useState<PatrakPrintMode>("attendance");
  const [registerRowsPerPage, setRegisterRowsPerPage] = useState(PATRAK_REGISTER_ROWS_DEFAULT);
  const [registerEmptyRows, setRegisterEmptyRows] = useState(PATRAK_EMPTY_ROWS_DEFAULT);
  const [registerFillPage, setRegisterFillPage] = useState(false);
  const [schoolCode, setSchoolCode] = useState("");
  const [patrakFonts, setPatrakFonts] = useState<Record<PatrakFontKey, number>>(() => defaultPatrakFonts());
  const onPatrakFontsChange = useCallback((next: Record<PatrakFontKey, number>) => {
    setPatrakFonts(next);
  }, []);
  const resolvedSchoolCode = schoolCode || letterheadCode;

  const onRowsPerPageChange = useCallback((raw: string) => {
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n)) return;
    setRegisterRowsPerPage(
      Math.min(PATRAK_REGISTER_ROWS_MAX, Math.max(PATRAK_REGISTER_ROWS_MIN, n)),
    );
  }, []);

  const onEmptyRowsChange = useCallback((raw: string) => {
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n)) return;
    setRegisterEmptyRows(
      Math.min(PATRAK_EMPTY_ROWS_MAX, Math.max(PATRAK_EMPTY_ROWS_MIN, n)),
    );
  }, []);

  const showPreview = useCallback(() => setSource("preview"), []);

  useEffect(() => {
    if (searchParams.get("preview") === "1") showPreview();
  }, [searchParams, showPreview]);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ type: "patrak", month: filters.month, year: filters.year });
    if (filters.classId) params.set("classId", filters.classId);
    if (filters.standard) params.set("standard", filters.standard);
    if (filters.section) params.set("section", filters.section);
    setLoadError("");
    const res = await fetch(`/api/certificates?${params}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.patrak) {
      setPatrak(null);
      setRegisterRows([]);
      setAdmissions([]);
      setLeavers([]);
      setSource("none");
      setLoadError(typeof data.error === "string" ? data.error : t("certificates.previewOrLoad"));
      return;
    }
    setPatrak(data.patrak || null);
    setRegisterRows(data.registerRows || []);
    setAdmissions(data.admissions || []);
    setLeavers(data.leavers || []);
    setSchoolCode(String(data.schoolCode || "").trim());
    setSource("live");
  }, [filters, t]);

  const isPreview = source === "preview";
  const displayData = isPreview ? SAMPLE_PATRAK : patrak;
  const displayRegister = isPreview ? SAMPLE_CLASS_REGISTER : registerRows;
  const displayAdmissions = isPreview ? SAMPLE_ADMISSIONS : admissions;
  const displayLeavers = isPreview ? SAMPLE_LEAVERS : leavers;

  /** Selected mode drives both screen preview and print output. */
  const printRegister = useMemo(
    () =>
      printMode === "blank"
        ? blankRegisterRows(displayRegister)
        : displayRegister,
    [displayRegister, printMode],
  );

  return (
    <CertificatePrintShell
      title={t("certificates.patrakTitle")}
      isPreview={isPreview}
      onPreview={showPreview}
      onExitPreview={() => setSource(patrak ? "live" : "none")}
      canPrint={!!displayData}
      pageSize="legal"
      printMargin="3mm"
    >
      <CertificateFilters value={filters} onChange={setFilters} onLoad={load} showMonth />

      <div className="no-print mb-4 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
        <p className="mb-2 text-sm font-semibold text-slate-800">
          {t("certificates.patrakPrintMode")}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPrintMode("attendance")}
            className={`rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
              printMode === "attendance"
                ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {t("certificates.patrakPrintWithAttendance")}
          </button>
          <button
            type="button"
            onClick={() => setPrintMode("blank")}
            className={`rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
              printMode === "blank"
                ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {t("certificates.patrakPrintBlank")}
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {printMode === "blank"
            ? t("certificates.patrakPrintBlankHint")
            : t("certificates.patrakPrintWithHint")}
        </p>
      </div>

      <div className="no-print mb-4 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
        <p className="mb-2 text-sm font-semibold text-slate-800">
          {t("certificates.patrakRowsPerPage")}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm text-slate-600" htmlFor="patrak-rows-per-page">
              {t("certificates.patrakRowsPerPageLabel")}
            </label>
            <select
              id="patrak-rows-per-page"
              value={registerRowsPerPage}
              onChange={(e) => onRowsPerPageChange(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-sm"
            >
              {REGISTER_ROWS_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={PATRAK_REGISTER_ROWS_MIN}
              max={PATRAK_REGISTER_ROWS_MAX}
              value={registerRowsPerPage}
              onChange={(e) => onRowsPerPageChange(e.target.value)}
              className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-semibold text-slate-800 shadow-sm"
              aria-label={t("certificates.patrakRowsPerPageLabel")}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm text-slate-600" htmlFor="patrak-empty-rows">
              {t("certificates.patrakEmptyRowsLabel")}
            </label>
            <select
              id="patrak-empty-rows"
              value={registerEmptyRows}
              onChange={(e) => onEmptyRowsChange(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-sm"
            >
              {EMPTY_ROWS_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={PATRAK_EMPTY_ROWS_MIN}
              max={PATRAK_EMPTY_ROWS_MAX}
              value={registerEmptyRows}
              onChange={(e) => onEmptyRowsChange(e.target.value)}
              className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-semibold text-slate-800 shadow-sm"
              aria-label={t("certificates.patrakEmptyRowsLabel")}
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={registerFillPage}
              onChange={(e) => setRegisterFillPage(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            {t("certificates.patrakFillPageLabel")}
          </label>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {t("certificates.patrakRowsPerPageHint")}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          {t("certificates.patrakEmptyRowsHint")}
        </p>
      </div>

      <div className="no-print mb-3">
        <PatrakFontEditor fonts={patrakFonts} onChange={onPatrakFontsChange} />
      </div>
      {loadError ? (
        <p className="no-print text-center text-sm text-red-700">{loadError}</p>
      ) : null}
      {displayData ? (
        <MonthlyAttendancePatrakView
          data={displayData}
          registerRows={printRegister}
          admissions={displayAdmissions}
          leavers={displayLeavers}
          fonts={patrakFonts}
          printMode={printMode}
          schoolCode={resolvedSchoolCode}
          registerRowsPerPage={registerRowsPerPage}
          registerEmptyRows={registerEmptyRows}
          registerFillPage={registerFillPage}
        />
      ) : (
        <p className="no-print text-slate-500 text-center py-12">{t("certificates.previewOrLoad")}</p>
      )}
    </CertificatePrintShell>
  );
}

export default function MonthlyAttendancePage() {
  return <Suspense><MonthlyAttendanceContent /></Suspense>;
}
