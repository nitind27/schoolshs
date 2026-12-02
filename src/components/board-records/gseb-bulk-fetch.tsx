"use client";

import { useCallback, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Globe,
  StopCircle,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/loader";
import { toast } from "@/components/ui/toast";
import { useT } from "@/i18n/locale-provider";
import type { BoardResultListRow } from "@/lib/board-records/result-list-data";

export type GsebBulkStudent = {
  id: string;
  name: string;
  seatNo?: string | null;
};

type RowStatus = "pending" | "running" | "ok" | "fail" | "skip";
type RowState = GsebBulkStudent & { status: RowStatus; message?: string };

const BATCH_DELAY_MS = 600;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function seatDigitLen(standard: "10" | "12") {
  return standard === "12" ? 6 : 7;
}

export function GsebBulkFetch({
  students,
  standard,
  onComplete,
  compact = false,
  onGoEntry,
}: {
  students: GsebBulkStudent[];
  standard: "10" | "12";
  onComplete?: () => void;
  compact?: boolean;
  onGoEntry?: () => void;
}) {
  const t = useT();
  const abortRef = useRef(false);
  const [running, setRunning] = useState(false);
  const [rows, setRows] = useState<RowState[]>([]);
  const [open, setOpen] = useState(false);

  const minDigits = seatDigitLen(standard);
  const eligible = students.filter((s) => {
    const digits = (s.seatNo || "").replace(/\D/g, "");
    return !!s.seatNo && s.seatNo !== "—" && digits.length === minDigits;
  });

  const start = useCallback(async () => {
    if (!eligible.length) {
      toast.warning(t("boardRecords.gsebBulkNoSeats"));
      return;
    }

    abortRef.current = false;
    setOpen(true);
    setRunning(true);

    const initial: RowState[] = eligible.map((s) => ({ ...s, status: "pending" }));
    setRows(initial);

    let okSoFar = 0;

    for (let i = 0; i < eligible.length; i++) {
      if (abortRef.current) break;

      const student = eligible[i];
      setRows((prev) =>
        prev.map((r) => (r.id === student.id ? { ...r, status: "running" } : r)),
      );

      try {
        const res = await fetch("/api/board-records/fetch-gseb", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ studentId: student.id, standard }),
        });
        const data = await res.json();

        if (res.ok && data.result && data.result.studentName && data.result.percentage != null) {
          okSoFar++;
          const pct = data.result.percentage;
          const label = `${pct}%${data.result.result ? ` · ${data.result.result}` : ""}`;
          setRows((prev) =>
            prev.map((r) =>
              r.id === student.id ? { ...r, status: "ok", message: label } : r,
            ),
          );
        } else {
          setRows((prev) =>
            prev.map((r) =>
              r.id === student.id
                ? {
                    ...r,
                    status: "fail",
                    message:
                      data.error ||
                      (data.invalidSeat
                        ? "અમાન્ય સીટ નંબર"
                        : data.cleared
                          ? "પરિણામ મળ્યું નથી"
                          : "ડેટા મળ્યો નથી"),
                  }
                : r,
            ),
          );
        }
      } catch {
        setRows((prev) =>
          prev.map((r) =>
            r.id === student.id ? { ...r, status: "fail", message: "નેટવર્ક ભૂલ" } : r,
          ),
        );
      }

      if (i < eligible.length - 1 && !abortRef.current) {
        await sleep(BATCH_DELAY_MS);
      }
    }

    setRunning(false);
    if (!abortRef.current) {
      toast.info(
        `GSEB પ્રક્રિયા પૂર્ણ (${okSoFar}/${eligible.length} સફળ)`,
      );
    }
    onComplete?.();
  }, [eligible, onComplete, standard, t]);

  const stop = () => {
    abortRef.current = true;
    setRunning(false);
    toast.info("GSEB ફેચ રોકવામાં આવ્યું");
  };

  const finished = rows.filter((r) => r.status === "ok" || r.status === "fail").length;
  const progress = eligible.length ? Math.round((finished / eligible.length) * 100) : 0;
  const okCount = rows.filter((r) => r.status === "ok").length;
  const failCount = rows.filter((r) => r.status === "fail").length;

  return (
    <div
      className={
        compact
          ? ""
          : "rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50/80 via-white to-sky-50/40 p-4 sm:p-5 shadow-sm space-y-3"
      }
    >
      {!compact && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-100/70 px-2.5 py-0.5 text-[10px] font-extrabold text-violet-900">
              <Globe className="h-3 w-3" />
              result.gseb.org લાઈવ સિંક
            </div>
            <p className="text-sm sm:text-base font-black text-slate-900">
              {t("boardRecords.gsebBulkTitle")}
            </p>
            <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
              {standard === "12" ? t("boardRecords.gsebBulkDescHsc") : t("boardRecords.gsebBulkDesc")}
            </p>
          </div>

          <div className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs tabular-nums">
            <span className="block text-[10px] font-bold text-slate-400">ફેચ માટે તૈયાર</span>
            <strong className="text-sm font-black text-violet-800">
              {eligible.length} / {students.length} વિદ્યાર્થી
            </strong>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size={compact ? "sm" : "default"}
          disabled={running || eligible.length === 0}
          onClick={() => void start()}
          className="gap-1.5 bg-gradient-to-r from-[#0f294a] to-violet-700 hover:from-[#08172b] hover:to-violet-800 text-white shadow-xs"
        >
          {running ? <Spinner size="sm" /> : <Download className="h-4 w-4" />}
          {running
            ? t("boardRecords.gsebBulkRunning", { done: finished, total: eligible.length })
            : t("boardRecords.gsebBulkBtn", { count: eligible.length })}
        </Button>

        {running && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={stop}
            className="border-rose-200 text-rose-700 hover:bg-rose-50"
          >
            <StopCircle className="h-3.5 w-3.5" />
            {t("common.cancel")}
          </Button>
        )}

        {!running && eligible.length === 0 && onGoEntry && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onGoEntry}
            className="border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
          >
            પહેલાં સીટ નંબર ઉમેરો →
          </Button>
        )}

        {!running && eligible.length > 0 && students.length > eligible.length && (
          <span className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
            {t("boardRecords.gsebBulkMissingSeats", { count: students.length - eligible.length })}
          </span>
        )}
      </div>

      {open && (
        <div className="mt-3 space-y-2.5">
          <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-violet-600 to-teal-500 transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-xs font-semibold text-slate-600 tabular-nums">
            {t("boardRecords.gsebBulkProgress", {
              done: finished,
              total: eligible.length,
              ok: okCount,
              fail: failCount,
            })}
          </p>
          <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 bg-white text-xs divide-y divide-slate-100">
            {rows.map((r) => (
              <div key={r.id} className="flex items-center gap-2 px-3 py-2">
                {r.status === "running" && <Spinner size="sm" />}
                {r.status === "ok" && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />}
                {r.status === "fail" && <XCircle className="h-3.5 w-3.5 text-red-500 shrink-0" />}
                {r.status === "pending" && <AlertCircle className="h-3.5 w-3.5 text-slate-300 shrink-0" />}
                <span className="flex-1 truncate font-semibold text-slate-800">{r.name}</span>
                <span className="font-mono text-slate-500 shrink-0">{r.seatNo}</span>
                {r.message && (
                  <span
                    className={`shrink-0 font-bold ${r.status === "ok" ? "text-emerald-700" : "text-red-600"}`}
                  >
                    {r.message}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function studentsToGsebBulk(
  list: { id: string; firstName: string; surname: string; boardSeatNo?: string }[],
): GsebBulkStudent[] {
  return list.map((s) => ({
    id: s.id,
    name: `${s.firstName} ${s.surname}`.trim(),
    seatNo: s.boardSeatNo || null,
  }));
}

export function ResultListGsebFetch({
  classId,
  standard,
  eligibleCount,
  onComplete,
}: {
  classId: string;
  standard: "10" | "12";
  eligibleCount: number;
  onComplete: (payload: {
    rows: BoardResultListRow[];
    summary: { ok: number; fail: number; eligible: number };
  }) => void;
}) {
  const t = useT();
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<{ ok: number; fail: number; eligible: number } | null>(null);

  const fetchAll = async () => {
    if (!classId || eligibleCount === 0) {
      toast.warning(t("boardRecords.gsebBulkNoSeats"));
      return;
    }
    setRunning(true);
    setSummary(null);
    try {
      const res = await fetch("/api/board-records/result-list/fetch-gseb", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Fetch failed");
      setSummary({ ok: data.summary.ok, fail: data.summary.fail, eligible: data.summary.eligible });
      onComplete({ rows: data.rows, summary: data.summary });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "GSEB fetch failed");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-sm font-bold text-slate-900">{t("boardRecords.resultListFetchGseb")}</p>
        <p className="text-xs text-slate-600 mt-0.5">
          {standard === "12" ? t("boardRecords.gsebBulkDescHsc") : t("boardRecords.gsebBulkDesc")}
        </p>
        {summary && (
          <p className="text-xs text-emerald-700 font-semibold mt-1">
            {t("boardRecords.resultListFetchGsebDone", {
              ok: summary.ok,
              fail: summary.fail,
              total: summary.eligible,
            })}
          </p>
        )}
      </div>
      <Button
        type="button"
        size="sm"
        disabled={running || eligibleCount === 0}
        onClick={() => void fetchAll()}
        className="gap-1.5 bg-violet-600 hover:bg-violet-700 shrink-0"
      >
        {running ? <Spinner size="sm" /> : <Download className="h-4 w-4" />}
        {running
          ? t("boardRecords.gsebBulkRunning", { done: "…", total: eligibleCount })
          : t("boardRecords.gsebBulkBtn", { count: eligibleCount })}
      </Button>
    </div>
  );
}
