"use client";

import { useEffect, useState } from "react";
import {
  Award,
  Calculator,
  CheckCircle2,
  Percent,
  RotateCcw,
  Save,
  ShieldCheck,
} from "lucide-react";
import {
  DEFAULT_EXAM_RULES,
  gradeFromPercent,
  isSubjectPassing,
  requiredMarksForTotal,
  type ExamGradeBand,
  type ExamRules,
} from "@/lib/results/exam-rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/loader";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const GRADE_TONE: Record<string, string> = {
  A1: "bg-emerald-100 text-emerald-900 border-emerald-200",
  A2: "bg-teal-100 text-teal-900 border-teal-200",
  B1: "bg-sky-100 text-sky-900 border-sky-200",
  B2: "bg-blue-100 text-blue-900 border-blue-200",
  C1: "bg-indigo-100 text-indigo-900 border-indigo-200",
  C2: "bg-amber-100 text-amber-900 border-amber-200",
  D: "bg-orange-100 text-orange-900 border-orange-200",
  E: "bg-rose-100 text-rose-900 border-rose-200",
};

export function ExamRulesPanel() {
  const [rules, setRules] = useState<ExamRules>(DEFAULT_EXAM_RULES);
  const [canEdit, setCanEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Live simulator inputs
  const [simOutOf, setSimOutOf] = useState(80);
  const [simObtained, setSimObtained] = useState(26);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/exams/rules", { cache: "no-store" })
      .then((res) => res.json().then((d) => ({ ok: res.ok, d })))
      .then(({ ok, d }) => {
        if (cancelled) return;
        if (!ok) throw new Error(d?.error || "Failed to load rules");
        if (d?.rules) setRules(d.rules);
        setCanEdit(Boolean(d?.canEdit));
      })
      .catch((e) => {
        if (!cancelled) {
          toast.error(e instanceof Error ? e.message : "નિયમો લોડ થઈ શક્યા નહીં");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const updatePassPercent = (val: number) => {
    const safe = Math.min(100, Math.max(1, Math.round(val * 10) / 10));
    setRules((prev) => ({
      ...prev,
      passPercent: safe,
      passMarks: safe,
    }));
  };

  const updateBand = (index: number, patch: Partial<ExamGradeBand>) => {
    setRules((prev) => ({
      ...prev,
      grades: prev.grades.map((b, i) => (i === index ? { ...b, ...patch } : b)),
    }));
  };

  const resetDefaults = () => {
    setRules({
      ...DEFAULT_EXAM_RULES,
      grades: DEFAULT_EXAM_RULES.grades.map((g) => ({ ...g })),
    });
    toast.push({
      title: "બોર્ડના ડિફોલ્ટ નિયમો લાગુ કર્યા (Save કરવાનું બાકી)",
      variant: "info",
      duration: 2400,
    });
  };

  const saveRules = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/exams/rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save rules");
      if (data.rules) setRules(data.rules);
      toast.success("શાળાના પાસ % અને ગ્રેડ નિયમો સેવ થઈ ગયા");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "નિયમો સેવ ન થઈ શક્યા");
    } finally {
      setSaving(false);
    }
  };

  const simPct =
    simOutOf > 0 ? Math.min(100, Math.round((simObtained / simOutOf) * 1000) / 10) : 0;
  const simPass = isSubjectPassing(simObtained, simOutOf, rules);
  const simGrade = gradeFromPercent(simPct, rules);
  const simReq = requiredMarksForTotal(simOutOf, rules);

  if (loading) {
    return (
      <div className="flex justify-center py-14">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="subhub__panel">
      <div className="subhub__panel-head">
        <div>
          <h2 className="subhub__panel-title">શાળાના પાસ % અને ગ્રેડ નિયમો</h2>
          <p className="subhub__panel-desc">
            આખી શાળાના પરિણામ, ગ્રેડ બેન્ડ (A1–E) અને 50 / 80 / 100 મુજબના ડિફોલ્ટ પાસ ગુણ અહીંથી નક્કી કરો.
          </p>
        </div>
        {canEdit && (
          <div className="subhub__actions">
            <Button type="button" variant="outline" size="sm" onClick={resetDefaults}>
              <RotateCcw className="h-3.5 w-3.5" />
              ડિફોલ્ટ રીસેટ
            </Button>
            <Button
              type="button"
              variant="success"
              size="sm"
              disabled={saving}
              onClick={() => void saveRules()}
            >
              {saving ? <Spinner size="sm" /> : <Save className="h-3.5 w-3.5" />}
              {saving ? "સેવ થાય છે..." : "નિયમો સેવ કરો"}
            </Button>
          </div>
        )}
      </div>

      <div className="grid gap-4 p-3 sm:p-4 lg:grid-cols-12">
        {/* Left: Pass rule + Live Simulator */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-sky-50/40 p-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0f294a] text-amber-300">
                <Percent className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-black text-slate-900">ડિફોલ્ટ પાસ ટકાવારી</h3>
                <p className="text-[11px] text-slate-500">
                  દરેક વિષય અને કુલ પરિણામ માટે ન્યૂનતમ પાસ %
                </p>
              </div>
            </div>

            <div className="flex items-end gap-3">
              <div className="flex-1">
                <Input
                  label="પાસ થવાના ટકા (%)"
                  type="number"
                  min={1}
                  max={100}
                  step={0.5}
                  disabled={!canEdit}
                  value={rules.passPercent}
                  onChange={(e) => updatePassPercent(Number(e.target.value) || 33)}
                />
              </div>
              <div className="flex flex-wrap gap-1.5 pb-0.5">
                {[33, 35, 40].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => updatePassPercent(pct)}
                    className={cn(
                      "rounded-lg border px-2.5 py-2 text-xs font-extrabold transition",
                      Math.abs(rules.passPercent - pct) < 0.01
                        ? "border-teal-600 bg-teal-600 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-teal-300",
                    )}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 tabular-nums">
              {[50, 80, 100].map((outOf) => (
                <div
                  key={outOf}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-center"
                >
                  <div className="text-[10px] font-bold text-slate-500">
                    /{outOf} માંથી પાસ
                  </div>
                  <div className="mt-0.5 text-sm font-black text-emerald-700">
                    {requiredMarksForTotal(outOf, rules)} ગુણ
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-50/70 via-white to-sky-50/50 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-teal-700" />
              <h3 className="text-xs font-black text-slate-900">
                લાઈવ પાસ અને ગ્રેડ કેલ્ક્યુલેટર
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Input
                label="મેળવેલ ગુણ"
                type="number"
                min={0}
                max={simOutOf}
                value={simObtained}
                onChange={(e) => setSimObtained(Math.max(0, Number(e.target.value) || 0))}
              />
              <Input
                label="કુલ ગુણ (માંથી)"
                type="number"
                min={1}
                max={500}
                value={simOutOf}
                onChange={(e) => {
                  const nextOut = Math.max(1, Number(e.target.value) || 100);
                  setSimOutOf(nextOut);
                  setSimObtained((prev) => Math.min(prev, nextOut));
                }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 tabular-nums">
              <div>
                <div className="text-[10px] font-bold text-slate-500">પરિણામ</div>
                <div className="flex items-center gap-1.5 text-sm font-black">
                  {simPass ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" />
                      પાસ (≥{simReq})
                    </span>
                  ) : (
                    <span className="text-rose-700">નાપાસ (જરૂરી ≥{simReq})</span>
                  )}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-bold text-slate-500">ટકા · ગ્રેડ</div>
                <div className="flex items-center justify-end gap-1.5">
                  <span className="text-sm font-black text-slate-900">{simPct}%</span>
                  <span
                    className={cn(
                      "rounded-md border px-1.5 py-0.5 text-xs font-black",
                      GRADE_TONE[simGrade] || "bg-slate-100 text-slate-800 border-slate-200",
                    )}
                  >
                    {simGrade}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Grade Scale Table */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <Award className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-black text-slate-900">ગ્રેડ બેન્ડ સ્કેલ (A1 – E)</h3>
                <p className="text-[11px] text-slate-500">
                  દરેક ગ્રેડ માટે ઓછામાં ઓછા ટકા (%) સેટ કરો
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
              {canEdit ? "એડિટ સક્ષમ" : "ફક્ત જોવા માટે"}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase">
                  <th className="py-2 pr-3">ગ્રેડ</th>
                  <th className="py-2 pr-3">ન્યૂનતમ %</th>
                  <th className="py-2 pr-3">ગુજરાતી લેબલ</th>
                  <th className="py-2">English</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rules.grades.map((band, idx) => (
                  <tr key={`${band.grade}-${idx}`} className="hover:bg-slate-50/70">
                    <td className="py-2 pr-3">
                      <span
                        className={cn(
                          "inline-flex min-w-[2.25rem] justify-center rounded-lg border px-2 py-1 text-xs font-black",
                          GRADE_TONE[band.grade] || "bg-slate-100 text-slate-800 border-slate-200",
                        )}
                      >
                        {band.grade}
                      </span>
                    </td>
                    <td className="py-2 pr-3 w-28">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={!canEdit}
                        value={band.minPercent}
                        onChange={(e) =>
                          updateBand(idx, {
                            minPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                          })
                        }
                        className="h-8 w-20 rounded-lg border border-slate-300 px-2 text-xs font-bold text-slate-900 tabular-nums disabled:bg-slate-50"
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={band.labelGu}
                        onChange={(e) => updateBand(idx, { labelGu: e.target.value })}
                        className="h-8 w-full min-w-[5rem] rounded-lg border border-slate-300 px-2 text-xs font-semibold text-slate-800 disabled:bg-slate-50"
                      />
                    </td>
                    <td className="py-2">
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={band.labelEn}
                        onChange={(e) => updateBand(idx, { labelEn: e.target.value })}
                        className="h-8 w-full min-w-[5rem] rounded-lg border border-slate-300 px-2 text-xs font-semibold text-slate-800 disabled:bg-slate-50"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
