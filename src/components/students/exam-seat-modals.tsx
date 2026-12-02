"use client";

import { useMemo, useState } from "react";
import {
  Armchair,
  Grid2x2,
  Printer,
  Wand2,
} from "lucide-react";
import { compareRollNumbers } from "@/lib/attendance";
import { studentListName } from "@/lib/student-names";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InfoModal } from "@/components/ui/info-modal";
import { cn } from "@/lib/utils";

export const SEAT_PATTERN = /^[A-Z0-9][A-Z0-9/_-]{0,39}$/;

export type SeatStudentLite = {
  id: string;
  firstName: string;
  middleName?: string | null;
  surname: string;
  firstNameGu?: string | null;
  middleNameGu?: string | null;
  surnameGu?: string | null;
  fatherName?: string | null;
  fatherNameGu?: string | null;
  grNumber?: string | null;
  rollNumber?: string | null;
  seatNumber: string;
};

type SortMode = "roll" | "gr" | "name";
type ApplyTarget = "all" | "missing";

export function CustomSeatGeneratorModal({
  isOpen,
  onClose,
  students,
  existingDrafts,
  defaultSection,
  onApplyDrafts,
}: {
  isOpen: boolean;
  onClose: () => void;
  students: SeatStudentLite[];
  existingDrafts: Record<string, string>;
  defaultSection: string;
  onApplyDrafts: (nextDrafts: Record<string, string>, description: string) => void;
}) {
  const [prefix, setPrefix] = useState("");
  const [startNum, setStartNum] = useState(1);
  const [padDigits, setPadDigits] = useState<0 | 2 | 3>(0);
  const [suffix, setSuffix] = useState(
    defaultSection ? `-${defaultSection.trim().toUpperCase()}` : "",
  );
  const [sortMode, setSortMode] = useState<SortMode>("roll");
  const [applyTarget, setApplyTarget] = useState<ApplyTarget>("all");

  const sortedStudents = useMemo(() => {
    return [...students].sort((a, b) => {
      if (sortMode === "name") {
        return (
          studentListName(a).localeCompare(studentListName(b), undefined, {
            sensitivity: "base",
          }) || compareRollNumbers(a.rollNumber, b.rollNumber)
        );
      }
      if (sortMode === "gr") {
        return (
          compareRollNumbers(a.grNumber, b.grNumber) ||
          compareRollNumbers(a.rollNumber, b.rollNumber)
        );
      }
      return (
        compareRollNumbers(a.rollNumber, b.rollNumber) ||
        a.surname.localeCompare(b.surname, undefined, { sensitivity: "base" }) ||
        a.firstName.localeCompare(b.firstName, undefined, { sensitivity: "base" })
      );
    });
  }, [students, sortMode]);

  const generatedMap = useMemo(() => {
    const cleanPrefix = prefix.trim().toUpperCase();
    const cleanSuffix = suffix.trim().toUpperCase();
    const next: Record<string, string> = { ...existingDrafts };
    let cursor = Math.max(1, Math.floor(startNum) || 1);

    for (const student of sortedStudents) {
      if (applyTarget === "missing" && String(next[student.id] || "").trim()) {
        continue;
      }
      const numStr =
        padDigits > 0 ? String(cursor).padStart(padDigits, "0") : String(cursor);
      next[student.id] = `${cleanPrefix}${numStr}${cleanSuffix}`.slice(0, 40);
      cursor += 1;
    }
    return next;
  }, [applyTarget, existingDrafts, padDigits, prefix, sortedStudents, startNum, suffix]);

  const previewSeats = useMemo(() => {
    return sortedStudents
      .slice(0, 4)
      .map((s) => ({
        id: s.id,
        name: studentListName(s),
        seat: generatedMap[s.id] || "—",
      }));
  }, [generatedMap, sortedStudents]);

  const lastPreview = useMemo(() => {
    const last = sortedStudents[sortedStudents.length - 1];
    if (!last) return null;
    return {
      name: studentListName(last),
      seat: generatedMap[last.id] || "—",
    };
  }, [generatedMap, sortedStudents]);

  const hasInvalidGenerated = useMemo(() => {
    return sortedStudents.some((s) => {
      const val = (generatedMap[s.id] || "").trim();
      return Boolean(val) && !SEAT_PATTERN.test(val);
    });
  }, [generatedMap, sortedStudents]);

  return (
    <InfoModal
      isOpen={isOpen}
      onClose={onClose}
      title="કસ્ટમ બેઠક નંબર જનરેટર"
      eyebrow="Smart Series Builder"
      wide
    >
      <div className="space-y-4">
        <p className="text-xs text-slate-600">
          તમારી જરૂરિયાત મુજબ પ્રિફિક્સ, શરૂઆતનો નંબર, ઝીરો-પેડિંગ અને ક્રમ પસંદ કરી સીધા બેઠક નંબર બનાવો.
        </p>

        {/* Quick Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-extrabold text-slate-500 mr-1">ઝડપી ફોર્મેટ:</span>
          {[
            {
              label: "101, 102...",
              p: "",
              start: 101,
              pad: 0 as const,
              suf: "",
            },
            {
              label: "S001, S002...",
              p: "S",
              start: 1,
              pad: 3 as const,
              suf: "",
            },
            {
              label: `1-${defaultSection || "A"}, 2-${defaultSection || "A"}`,
              p: "",
              start: 1,
              pad: 0 as const,
              suf: defaultSection ? `-${defaultSection.toUpperCase()}` : "-A",
            },
            {
              label: "EX-01, EX-02...",
              p: "EX-",
              start: 1,
              pad: 2 as const,
              suf: "",
            },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setPrefix(preset.p);
                setStartNum(preset.start);
                setPadDigits(preset.pad);
                setSuffix(preset.suf);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-teal-400 hover:bg-teal-50"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <Input
            label="પ્રિફિક્સ (Prefix)"
            value={prefix}
            maxLength={12}
            onChange={(e) => setPrefix(e.target.value.toUpperCase())}
            placeholder="દા.ત. S અથવા EX-"
            className="font-mono uppercase"
          />
          <Input
            label="શરૂઆતનો નંબર"
            type="number"
            min={1}
            value={startNum}
            onChange={(e) => setStartNum(Math.max(1, Number(e.target.value) || 1))}
          />
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              અંકો (Zero Pad)
            </label>
            <select
              value={padDigits}
              onChange={(e) => setPadDigits(Number(e.target.value) as 0 | 2 | 3)}
              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900"
            >
              <option value={0}>નોર્મલ (1, 2, 10)</option>
              <option value={2}>2 અંક (01, 02)</option>
              <option value={3}>3 અંક (001, 002)</option>
            </select>
          </div>
          <Input
            label="સફિક્સ (Suffix)"
            value={suffix}
            maxLength={10}
            onChange={(e) => setSuffix(e.target.value.toUpperCase())}
            placeholder="દા.ત. -A"
            className="font-mono uppercase"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-slate-700">વિદ્યાર્થી ક્રમ (Sort By)</p>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "roll" as const, label: "રોલ નંબર" },
                  { id: "gr" as const, label: "GR નંબર" },
                  { id: "name" as const, label: "નામ (A-Z)" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortMode(opt.id)}
                  className={cn(
                    "rounded-xl border px-2 py-2 text-[11px] font-bold transition",
                    sortMode === opt.id
                      ? "border-teal-600 bg-teal-50 text-teal-900"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-bold text-slate-700">કોને લાગુ કરવું?</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: "all" as const, label: "બધા વિદ્યાર્થી" },
                  { id: "missing" as const, label: "ફક્ત ખાલી હોય તે" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setApplyTarget(opt.id)}
                  className={cn(
                    "rounded-xl border px-2 py-2 text-[11px] font-bold transition",
                    applyTarget === opt.id
                      ? "border-sky-600 bg-sky-50 text-sky-900"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live Preview */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-extrabold text-slate-700">
            <span>લાઈવ પ્રીવ્યૂ ({sortedStudents.length} વિદ્યાર્થી)</span>
            {lastPreview && (
              <span className="font-mono text-[11px] text-teal-800">
                છેલ્લો નંબર: {lastPreview.seat}
              </span>
            )}
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {previewSeats.map((row) => (
              <div
                key={row.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              >
                <span className="truncate font-semibold text-slate-800">{row.name}</span>
                <span className="rounded-md bg-[#0f294a] px-2 py-0.5 font-mono text-[11px] font-black text-amber-300 shrink-0">
                  {row.seat}
                </span>
              </div>
            ))}
          </div>
        </div>

        {hasInvalidGenerated && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
            પ્રિફિક્સ/સફિક્સમાં ફક્ત A-Z, 0-9, -, /, _ જ વાપરી શકાય અને અક્ષર કે અંકથી શરૂ થવું જોઈએ.
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200">
          <Button type="button" variant="outline" onClick={onClose}>
            રદ કરો
          </Button>
          <Button
            type="button"
            disabled={hasInvalidGenerated || !sortedStudents.length}
            onClick={() => {
              onApplyDrafts(
                generatedMap,
                applyTarget === "missing"
                  ? "ખાલી વિદ્યાર્થીઓ માટે નવા બેઠક નંબર ઉમેર્યા"
                  : "બધા વિદ્યાર્થીઓ માટે કસ્ટમ સિરીઝ લાગુ કરી",
              );
              onClose();
            }}
          >
            <Wand2 className="h-3.5 w-3.5" />
            લાગુ કરો (પછી Save કરો)
          </Button>
        </div>
      </div>
    </InfoModal>
  );
}

export function ClassroomDeskPreviewModal({
  isOpen,
  onClose,
  classNameTitle,
  examLabel,
  students,
  drafts,
  onPrintSheet,
}: {
  isOpen: boolean;
  onClose: () => void;
  classNameTitle: string;
  examLabel: string;
  students: SeatStudentLite[];
  drafts: Record<string, string>;
  onPrintSheet: () => void;
}) {
  const [cols, setCols] = useState<2 | 3 | 4>(3);

  return (
    <InfoModal
      isOpen={isOpen}
      onClose={onClose}
      title={`${classNameTitle} · વર્ગખંડ બેઠક નકશો`}
      eyebrow={examLabel || "Seating Plan"}
      size="xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <Grid2x2 className="h-4 w-4 text-teal-700" />
            <span>હરોળ દીઠ બેઠક (Columns):</span>
            {([2, 3, 4] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCols(c)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs font-extrabold transition",
                  cols === c
                    ? "border-[#0f294a] bg-[#0f294a] text-white"
                    : "border-slate-200 bg-white text-slate-700",
                )}
              >
                {c} હરોળ
              </button>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onPrintSheet}>
            <Printer className="h-3.5 w-3.5" />
            A4 યાદી પ્રિન્ટ કરો
          </Button>
        </div>

        {/* Supervisor Board Strip */}
        <div className="mx-auto max-w-md rounded-xl border border-emerald-700/30 bg-gradient-to-r from-emerald-900 to-teal-900 py-2 text-center text-xs font-black tracking-wide text-emerald-50 shadow-sm">
          બોર્ડ / નિરીક્ષકની બાજુ (Front of Classroom)
        </div>

        <div
          className={cn(
            "grid gap-2.5",
            cols === 2 && "grid-cols-1 sm:grid-cols-2",
            cols === 3 && "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
            cols === 4 && "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
          )}
        >
          {students.map((student, idx) => {
            const seat = (drafts[student.id] || "").trim();
            return (
              <div
                key={student.id}
                className={cn(
                  "rounded-xl border p-2.5 transition",
                  seat
                    ? "border-slate-200 bg-white shadow-2xs"
                    : "border-amber-200 bg-amber-50/50",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 tabular-nums">
                    બેઠક #{idx + 1} · રોલ {student.rollNumber || "—"}
                  </span>
                  <span
                    className={cn(
                      "rounded-lg px-2 py-0.5 font-mono text-xs font-black tabular-nums",
                      seat
                        ? "bg-[#0f294a] text-amber-300"
                        : "bg-amber-200/70 text-amber-900",
                    )}
                  >
                    {seat || "ખાલી"}
                  </span>
                </div>
                <p className="mt-1.5 truncate text-xs font-extrabold text-slate-900">
                  {studentListName(student)}
                </p>
                <p className="text-[10px] font-mono text-slate-500">
                  GR: {student.grNumber || "—"}
                </p>
              </div>
            );
          })}
        </div>

        {!students.length && (
          <div className="py-10 text-center text-xs text-slate-500">
            <Armchair className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            કોઈ વિદ્યાર્થી ઉપલબ્ધ નથી
          </div>
        )}
      </div>
    </InfoModal>
  );
}
