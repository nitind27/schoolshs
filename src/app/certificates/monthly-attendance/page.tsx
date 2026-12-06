"use client";

import { useState, useCallback, useEffect, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CertificatePrintShell } from "@/components/certificates/certificate-print-shell";
import { CertificateFilters } from "@/components/certificates/certificate-filters";
import { MonthlyAttendancePatrakView } from "@/components/certificates/monthly-attendance-patrak";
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
import { useT } from "@/i18n/locale-provider";
import { DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";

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
  const [patrakFonts, setPatrakFonts] = useState<Record<PatrakFontKey, number>>(() => defaultPatrakFonts());
  const onPatrakFontsChange = useCallback((next: Record<PatrakFontKey, number>) => {
    setPatrakFonts(next);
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
