"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Armchair,
  BookOpen,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  Monitor,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import type { MarksDisplayMode } from "@/lib/results/exam-terms";
import { requiredMarksForTotal } from "@/lib/results/exam-rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InfoModal } from "@/components/ui/info-modal";
import { Spinner } from "@/components/ui/loader";
import { ClassSubjectsPanel } from "@/components/classes/class-subjects-panel";
import { cn } from "@/lib/utils";
import {
  isComputerItem,
  type ClassExamRow,
  type ClassOverviewStats,
  type TemplateItem,
} from "./exam-types";

type TFunc = (key: string, params?: Record<string, string | number>) => string;

function displayLabel(mode: MarksDisplayMode, t: TFunc): string {
  if (mode === "split") return t("examsHub.marksDisplaySplit");
  if (mode === "total") return t("examsHub.marksDisplayTotal");
  return t("examsHub.marksDisplayPaper");
}

const QUICK_EXAM_NAMES = [
  { labelEn: "First Exam", labelGu: "પ્રથમ પરીક્ષા", isFinal: false },
  { labelEn: "Second Exam", labelGu: "દ્વિતીય પરીક્ષા", isFinal: false },
  { labelEn: "Unit Test", labelGu: "એકમ કસોટી", isFinal: false },
  { labelEn: "Final Exam", labelGu: "વાર્ષિક પરીક્ષા", isFinal: true },
] as const;

export type ExamWizardModalProps = {
  isOpen: boolean;
  onClose: () => void;
  t: TFunc;
  saving: boolean;
  wizardStep: "type" | "marks";
  setWizardStep: (step: "type" | "marks") => void;
  editingTerm: TemplateItem | null;
  selectedClasses: ClassExamRow[];
  allClasses: ClassExamRow[];
  template: TemplateItem[];
  generalItems: TemplateItem[];
  pickedKey: string | null;
  pickedItem: TemplateItem | null;
  addingType: boolean;
  alreadyOnCount: number;
  draftName: string;
  setDraftName: (v: string) => void;
  draftNameGu: string;
  setDraftNameGu: (v: string) => void;
  draftFinal: boolean;
  setDraftFinal: (v: boolean) => void;
  draftTotalMax: number;
  draftMax: number;
  draftInternalMax: number;
  draftMarksDisplay: MarksDisplayMode;
  draftPassMarks: number;
  setDraftPassMarks: (v: number) => void;
  setDraftPassTouched: (v: boolean) => void;
  draftEntryOutOf: number;
  splitValid: boolean;
  passMarksValid: boolean;
  paperPct: number;
  onPickExamType: (item: TemplateItem) => void;
  onStartNewType: () => void;
  onConfirmNewType: () => void;
  onApplyMarksDisplay: (mode: MarksDisplayMode) => void;
  onApplyPreset: (
    total: number,
    paper: number,
    internal: number,
    mode: MarksDisplayMode,
    pass: number,
  ) => void;
  onSetDraftSplit: (
    total: number,
    paper: number,
    internal: number,
    modeOverride?: MarksDisplayMode,
    forceSyncPass?: boolean,
  ) => void;
  onCreateExam: () => void;
};

export function ExamWizardModal({
  isOpen,
  onClose,
  t,
  saving,
  wizardStep,
  setWizardStep,
  editingTerm,
  selectedClasses,
  allClasses,
  template,
  generalItems,
  pickedKey,
  pickedItem,
  addingType,
  alreadyOnCount,
  draftName,
  setDraftName,
  draftNameGu,
  setDraftNameGu,
  draftFinal,
  setDraftFinal,
  draftTotalMax,
  draftMax,
  draftInternalMax,
  draftMarksDisplay,
  draftPassMarks,
  setDraftPassMarks,
  setDraftPassTouched,
  draftEntryOutOf,
  splitValid,
  passMarksValid,
  paperPct,
  onPickExamType,
  onStartNewType,
  onConfirmNewType,
  onApplyMarksDisplay,
  onApplyPreset,
  onSetDraftSplit,
  onCreateExam,
}: ExamWizardModalProps) {
  const passPctOnBar =
    draftEntryOutOf > 0
      ? Math.min(100, Math.max(0, Math.round((draftPassMarks / draftEntryOutOf) * 100)))
      : 33;

  return (
    <InfoModal
      isOpen={isOpen}
      onClose={onClose}
      title={editingTerm ? t("examsHub.editExamTitle") : t("examsHub.createExamTitle")}
      eyebrow={t("examsHub.selectedCount", { count: selectedClasses.length })}
      wide
    >
      <div className="examhub-wizard">
        {/* Stepper Header */}
        <div className="examhub-steps">
          <button
            type="button"
            disabled={saving}
            onClick={() => !editingTerm && setWizardStep("type")}
            className={cn(
              "examhub-step text-left transition",
              wizardStep === "type" && "examhub-step--on",
              wizardStep === "marks" && "examhub-step--done cursor-pointer hover:border-teal-400",
            )}
          >
            <b>{wizardStep === "marks" ? <Check className="h-3.5 w-3.5" /> : "1"}</b>
            <div className="min-w-0">
              <span className="block truncate">{t("examsHub.wizardStepType")}</span>
              <small className="block truncate text-[10px] font-semibold opacity-75">
                {draftNameGu || pickedItem?.labelGu || "પ્રથમ / દ્વિતીય / વાર્ષિક"}
              </small>
            </div>
          </button>
          <div className={cn("examhub-step", wizardStep === "marks" && "examhub-step--on")}>
            <b>2</b>
            <div className="min-w-0">
              <span className="block truncate">{t("examsHub.wizardStepMarks")}</span>
              <small className="block truncate text-[10px] font-semibold opacity-75">
                કુલ {draftTotalMax} · પાસ {draftPassMarks}
              </small>
            </div>
          </div>
        </div>

        {/* Selected Classes Strip */}
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-600 mr-1">
            <GraduationCap className="h-3.5 w-3.5 text-teal-700" />
            વર્ગો ({selectedClasses.length}):
          </span>
          <div className="examhub-selected">
            {selectedClasses.slice(0, 7).map((row) => (
              <em key={row.id}>{row.name}</em>
            ))}
            {selectedClasses.length > 7 && <em>+{selectedClasses.length - 7} વધુ</em>}
          </div>
        </div>

        {wizardStep === "type" && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-black text-slate-900">{t("examsHub.pickExamType")}</p>
                <p className="mt-0.5 text-xs text-slate-500">{t("examsHub.pickExamTypeHint")}</p>
              </div>
              {generalItems.length > 0 && (
                <span className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                  {generalItems.length} ઉપલબ્ધ પ્રકાર
                </span>
              )}
            </div>

            {template.length === 0 && !addingType ? (
              <div className="examhub-empty">
                <p>{t("examsHub.emptyTypes")}</p>
              </div>
            ) : (
              generalItems.length > 0 && (
                <div className="examhub-types">
                  {generalItems.map((item) => {
                    const isSelected = pickedKey === item.key;
                    const appliedClassesCount = allClasses.filter((c) =>
                      (c.termsList || []).some((x) => x.key === item.key),
                    ).length;
                    const pass =
                      item.passMarks ??
                      requiredMarksForTotal(
                        item.marksDisplay === "total" ? item.totalMax : item.maxMarks,
                      );
                    return (
                      <button
                        key={item.key}
                        type="button"
                        className={cn(
                          "examhub-type relative",
                          item.role === "final" && "examhub-type--final",
                          isSelected && "examhub-type--on",
                        )}
                        onClick={() => onPickExamType(item)}
                      >
                        <span className="examhub-type__icon">
                          {item.role === "final" ? (
                            <Star className="h-4 w-4" />
                          ) : (
                            <BookOpenCheck className="h-4 w-4" />
                          )}
                        </span>
                        <span className="examhub-type__copy">
                          <span className="flex items-center justify-between gap-2">
                            <strong className="truncate">{item.labelGu || item.labelEn}</strong>
                            {isSelected && (
                              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-teal-600 text-white shrink-0">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                          </span>
                          <span>{item.labelEn}</span>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1">
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 tabular-nums">
                              કુલ {item.totalMax}
                            </span>
                            {(item.internalMax ?? 0) > 0 && (
                              <span className="rounded-md bg-amber-50 border border-amber-200/80 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 tabular-nums">
                                {item.maxMarks}+{item.internalMax}
                              </span>
                            )}
                            <span className="rounded-md bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 tabular-nums">
                              પાસ {pass}
                            </span>
                            <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 tabular-nums">
                              {appliedClassesCount}/{allClasses.length} વર્ગ
                            </span>
                          </div>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )
            )}

            {addingType ? (
              <div className="space-y-3 rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50/60 via-white to-sky-50/40 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-black text-slate-900">
                    નવો પરીક્ષા પ્રકાર બનાવો
                  </p>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {t("examsHub.newTypeHint")}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_EXAM_NAMES.map((preset) => (
                    <button
                      key={preset.labelEn}
                      type="button"
                      onClick={() => {
                        setDraftName(preset.labelEn);
                        setDraftNameGu(preset.labelGu);
                        setDraftFinal(preset.isFinal);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-teal-400 hover:bg-teal-50"
                    >
                      + {preset.labelGu}
                    </button>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label={t("examsHub.labelEn")}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="e.g. First Exam"
                  />
                  <Input
                    label={t("examsHub.labelGu")}
                    value={draftNameGu}
                    onChange={(e) => setDraftNameGu(e.target.value)}
                    placeholder="દા.ત. પ્રથમ પરીક્ષા"
                  />
                </div>
                <label className="flex items-center gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/50 px-3 py-2 text-xs font-bold text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftFinal}
                    onChange={(e) => setDraftFinal(e.target.checked)}
                    className="h-4 w-4 accent-amber-600"
                  />
                  <Star className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  <span>{t("examsHub.makeFinal")}</span>
                </label>
              </div>
            ) : (
              <button
                type="button"
                className="examhub-add-type w-full flex items-center justify-center gap-1.5"
                onClick={onStartNewType}
              >
                <Plus className="h-4 w-4" />
                {t("examsHub.addExamType")}
              </button>
            )}

            <div className="subhub__modal-actions">
              <Button type="button" variant="outline" onClick={onClose}>
                {t("common.cancel")}
              </Button>
              {addingType ? (
                <Button type="button" onClick={onConfirmNewType} disabled={!draftName.trim()}>
                  {t("common.next")}
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={!pickedKey}
                  onClick={() => setWizardStep("marks")}
                >
                  {t("common.next")}
                </Button>
              )}
            </div>
          </>
        )}

        {wizardStep === "marks" && (
          <div className="examhub-marks">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
              <div>
                <p className="flex flex-wrap items-center gap-2 text-sm font-black text-slate-900">
                  {draftFinal && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      <Star className="h-3 w-3" /> Final
                    </span>
                  )}
                  {draftNameGu || draftName || pickedItem?.labelGu || pickedItem?.labelEn}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">{t("examsHub.marksStepHint")}</p>
              </div>
              {alreadyOnCount > 0 && (
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                  {alreadyOnCount} વર્ગમાં અપડેટ થશે
                </span>
              )}
            </div>

            {/* Editable Gujarati / English Title in Step 2 too */}
            {editingTerm && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label={t("examsHub.labelGu")}
                  value={draftNameGu}
                  onChange={(e) => setDraftNameGu(e.target.value)}
                />
                <Input
                  label={t("examsHub.labelEn")}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                />
              </div>
            )}

            {/* Quick Standard Presets */}
            <div className="space-y-1.5">
              <p className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                ધોરણ મુજબ ઝડપી પ્રીસેટ (1-Click Presets)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  {
                    title: "ધો. 9 (પ્રથમ/દ્વિતીય)",
                    sub: "50 ગુણ · પાસ 17",
                    active: draftTotalMax === 50 && draftMarksDisplay === "paper",
                    onClick: () => onApplyPreset(50, 50, 0, "paper", 17),
                  },
                  {
                    title: "ધો. 10 (પ્રથમ/દ્વિતીય)",
                    sub: "80 ગુણ · પાસ 26",
                    active: draftTotalMax === 80 && draftMarksDisplay === "paper",
                    onClick: () => onApplyPreset(80, 80, 0, "paper", 26),
                  },
                  {
                    title: "100 · ફક્ત પેપર",
                    sub: "100 ગુણ · પાસ 33",
                    active: draftTotalMax === 100 && draftMarksDisplay === "paper",
                    onClick: () => onApplyPreset(100, 100, 0, "paper", 33),
                  },
                  {
                    title: "80 + 20 = 100",
                    sub: "પેપર+આંતરિક · પાસ 33",
                    active:
                      draftTotalMax === 100 &&
                      draftMax === 80 &&
                      draftInternalMax === 20 &&
                      draftMarksDisplay === "split",
                    onClick: () => onApplyPreset(100, 80, 20, "split", 33),
                  },
                ].map((preset) => (
                  <button
                    key={preset.title}
                    type="button"
                    onClick={preset.onClick}
                    className={cn(
                      "rounded-xl border px-2.5 py-2 text-left transition",
                      preset.active
                        ? "border-teal-500 bg-teal-50 text-teal-950 ring-1 ring-teal-300"
                        : "border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50/40",
                    )}
                  >
                    <span className="block text-[11px] font-black">{preset.title}</span>
                    <span className="block text-[10px] font-semibold text-slate-500 mt-0.5 tabular-nums">
                      {preset.sub}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Display Mode Selection */}
            <div className="space-y-2">
              <p className="text-xs font-extrabold text-slate-700">
                {t("examsHub.marksDisplayTitle")}
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                {(["split", "total", "paper"] as MarksDisplayMode[]).map((mode) => {
                  const on = draftMarksDisplay === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      className={cn(
                        "rounded-xl border px-3 py-2.5 text-left text-xs transition",
                        on
                          ? "border-sky-500 bg-sky-50/90 text-sky-950 ring-1 ring-sky-300"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
                      )}
                      onClick={() => onApplyMarksDisplay(mode)}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <strong className="block text-xs font-black">
                          {displayLabel(mode, t)}
                        </strong>
                        {on && <CheckCircle2 className="h-3.5 w-3.5 text-sky-600 shrink-0" />}
                      </div>
                      <span className="mt-1 block text-[10px] leading-snug opacity-80">
                        {mode === "split"
                          ? t("examsHub.marksDisplaySplitHint")
                          : mode === "total"
                            ? t("examsHub.marksDisplayTotalHint")
                            : t("examsHub.marksDisplayPaperHint")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Marks Inputs */}
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label={t("examsHub.totalOutOf")}
                type="number"
                min={0}
                value={draftTotalMax}
                onChange={(e) => {
                  const total = Math.max(0, Number(e.target.value) || 0);
                  if (draftMarksDisplay === "paper") {
                    onSetDraftSplit(total, total, 0);
                  } else {
                    onSetDraftSplit(total, draftMax, total - draftMax);
                  }
                }}
              />
              <div>
                <Input
                  label={t("examsHub.passOutOf")}
                  type="number"
                  min={0}
                  max={draftEntryOutOf}
                  value={draftPassMarks}
                  onChange={(e) => {
                    setDraftPassTouched(true);
                    setDraftPassMarks(Math.max(0, Number(e.target.value) || 0));
                  }}
                />
                <p className="mt-1 text-[11px] font-medium text-slate-500">
                  {t("examsHub.passOutOfHint")} · અહીંથી{" "}
                  <span className="font-bold text-emerald-700">
                    {draftPassMarks}/{draftEntryOutOf}
                  </span>{" "}
                  પાસ
                </p>
              </div>
            </div>

            {draftMarksDisplay === "paper" ? (
              <Input
                label={t("examsHub.paperOutOf")}
                type="number"
                min={0}
                value={draftMax}
                onChange={(e) => {
                  const paper = Math.max(0, Number(e.target.value) || 0);
                  onSetDraftSplit(paper, paper, 0);
                }}
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label={t("examsHub.paperOutOf")}
                  type="number"
                  min={0}
                  value={draftMax}
                  onChange={(e) => {
                    const paper = Math.max(0, Number(e.target.value) || 0);
                    onSetDraftSplit(draftTotalMax, paper, draftTotalMax - paper);
                  }}
                />
                <Input
                  label={t("examsHub.teacherOutOf")}
                  type="number"
                  min={0}
                  value={draftInternalMax}
                  onChange={(e) => {
                    const internal = Math.max(0, Number(e.target.value) || 0);
                    onSetDraftSplit(draftTotalMax, draftTotalMax - internal, internal);
                  }}
                />
              </div>
            )}

            {/* Split Bar Visualizer */}
            <div className="space-y-1.5">
              <div className="relative examhub-split" aria-hidden="true">
                <div
                  className="examhub-split__paper"
                  style={{
                    width: `${draftMarksDisplay === "paper" ? 100 : Math.max(paperPct, 10)}%`,
                  }}
                >
                  પેપર {draftMax}
                </div>
                {draftMarksDisplay !== "paper" && draftInternalMax > 0 && (
                  <div
                    className="examhub-split__internal"
                    style={{ width: `${Math.max(100 - paperPct, 10)}%` }}
                  >
                    આંતરિક {draftInternalMax}
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 tabular-nums">
                <span>
                  પાસ થવાની જરૂર: {draftPassMarks}/{draftEntryOutOf} ({passPctOnBar}%)
                </span>
                <span>કુલ આઉટ ઓફ: {draftTotalMax}</span>
              </div>
            </div>

            {/* Mini Live Teacher Sheet Column Preview */}
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="bg-[#0f294a] px-3 py-1.5 flex items-center justify-between text-[10px] font-bold text-sky-100">
                <span className="flex items-center gap-1.5">
                  <Eye className="h-3 w-3 text-amber-300" />
                  શિક્ષક માર્ક્સ એન્ટ્રી પ્રીવ્યૂ
                </span>
                <span className="text-amber-300">પાસ ≥ {draftPassMarks}</span>
              </div>
              <div className="grid grid-cols-4 gap-2 px-3 py-2 text-[11px] bg-slate-50 border-b border-slate-200 font-bold text-slate-600">
                <span>વિદ્યાર્થી</span>
                {draftMarksDisplay === "split" ? (
                  <>
                    <span className="text-center">પેપર (/{draftMax})</span>
                    <span className="text-center">આંતરિક (/{draftInternalMax})</span>
                    <span className="text-right">કુલ (/{draftTotalMax})</span>
                  </>
                ) : draftMarksDisplay === "total" ? (
                  <>
                    <span className="text-center col-span-2">કુલ ગુણ (/{draftTotalMax})</span>
                    <span className="text-right">સ્થિતિ</span>
                  </>
                ) : (
                  <>
                    <span className="text-center col-span-2">પેપર ગુણ (/{draftMax})</span>
                    <span className="text-right">સ્થિતિ</span>
                  </>
                )}
              </div>
              <div className="grid grid-cols-4 gap-2 px-3 py-2 text-xs font-semibold text-slate-800 tabular-nums">
                <span className="truncate">ઉદા. વિદ્યાર્થી</span>
                {draftMarksDisplay === "split" ? (
                  <>
                    <span className="text-center text-sky-700">
                      {Math.min(draftMax, draftPassMarks)}
                    </span>
                    <span className="text-center text-amber-700">{draftInternalMax}</span>
                    <span className="text-right font-black text-emerald-700">
                      {Math.min(draftTotalMax, draftPassMarks + draftInternalMax)} (Pass)
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-center col-span-2 text-sky-700">{draftPassMarks}</span>
                    <span className="text-right font-black text-emerald-700">Pass</span>
                  </>
                )}
              </div>
            </div>

            {!splitValid && (
              <p className="examhub-warn">
                {t("examsHub.splitError", {
                  paper: draftMax,
                  internal: draftInternalMax,
                  sum: draftMax + draftInternalMax,
                  total: draftTotalMax,
                })}
              </p>
            )}

            {!passMarksValid && (
              <p className="examhub-warn">
                {t("examsHub.passError", { pass: draftPassMarks, max: draftEntryOutOf })}
              </p>
            )}

            <div className="subhub__modal-actions">
              <Button
                type="button"
                variant="outline"
                onClick={() => setWizardStep("type")}
                disabled={saving || Boolean(editingTerm)}
              >
                {t("common.back")}
              </Button>
              <Button
                type="button"
                onClick={onCreateExam}
                disabled={saving || !splitValid || !passMarksValid || !pickedKey}
              >
                {saving ? <Spinner size="sm" /> : <Plus className="h-3.5 w-3.5" />}
                {t("examsHub.createAndApply")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </InfoModal>
  );
}

export type AddExamTypeModalProps = {
  isOpen: boolean;
  onClose: () => void;
  t: TFunc;
  saving: boolean;
  draftName: string;
  setDraftName: (v: string) => void;
  draftNameGu: string;
  setDraftNameGu: (v: string) => void;
  draftFinal: boolean;
  setDraftFinal: (v: boolean) => void;
  draftMarksDisplay: MarksDisplayMode;
  draftTotalMax: number;
  draftMax: number;
  draftInternalMax: number;
  draftPassMarks: number;
  setDraftPassMarks: (v: number) => void;
  setDraftPassTouched: (v: boolean) => void;
  draftEntryOutOf: number;
  splitValid: boolean;
  passMarksValid: boolean;
  onApplyMarksDisplay: (mode: MarksDisplayMode) => void;
  onSetDraftSplit: (
    total: number,
    paper: number,
    internal: number,
    modeOverride?: MarksDisplayMode,
    forceSyncPass?: boolean,
  ) => void;
  onConfirmAdd: () => void;
};

export function AddExamTypeModal({
  isOpen,
  onClose,
  t,
  saving,
  draftName,
  setDraftName,
  draftNameGu,
  setDraftNameGu,
  draftFinal,
  setDraftFinal,
  draftMarksDisplay,
  draftTotalMax,
  draftMax,
  draftInternalMax,
  draftPassMarks,
  setDraftPassMarks,
  setDraftPassTouched,
  draftEntryOutOf,
  splitValid,
  passMarksValid,
  onApplyMarksDisplay,
  onSetDraftSplit,
  onConfirmAdd,
}: AddExamTypeModalProps) {
  return (
    <InfoModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("examsHub.addExamType")}
      eyebrow="ટેમ્પ્લેટ પરીક્ષા"
    >
      <div className="subhub__modal-form space-y-3.5">
        <p className="text-xs text-slate-600">{t("examsHub.addExamHint")}</p>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_EXAM_NAMES.map((preset) => (
            <button
              key={preset.labelEn}
              type="button"
              onClick={() => {
                setDraftName(preset.labelEn);
                setDraftNameGu(preset.labelGu);
                setDraftFinal(preset.isFinal);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-teal-400 hover:bg-teal-50"
            >
              + {preset.labelGu}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label={t("examsHub.labelEn")}
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder="e.g. First Exam"
          />
          <Input
            label={t("examsHub.labelGu")}
            value={draftNameGu}
            onChange={(e) => setDraftNameGu(e.target.value)}
            placeholder="દા.ત. પ્રથમ પરીક્ષા"
          />
        </div>

        <label className="flex items-center gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/50 px-3 py-2 text-xs font-bold text-amber-900 cursor-pointer">
          <input
            type="checkbox"
            checked={draftFinal}
            onChange={(e) => setDraftFinal(e.target.checked)}
            className="h-4 w-4 accent-amber-600"
          />
          <Star className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          <span>{t("examsHub.makeFinal")}</span>
        </label>

        <div className="space-y-1.5">
          <p className="text-xs font-bold text-slate-700">{t("examsHub.marksDisplayTitle")}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {(["split", "total", "paper"] as MarksDisplayMode[]).map((mode) => {
              const on = draftMarksDisplay === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  className={cn(
                    "rounded-xl border px-2.5 py-2 text-left text-[11px] font-bold transition",
                    on
                      ? "border-sky-500 bg-sky-50 text-sky-950 ring-1 ring-sky-300"
                      : "border-slate-200 bg-white text-slate-700",
                  )}
                  onClick={() => onApplyMarksDisplay(mode)}
                >
                  {displayLabel(mode, t)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label={t("examsHub.totalOutOf")}
            type="number"
            min={0}
            value={draftTotalMax}
            onChange={(e) => {
              const total = Math.max(0, Number(e.target.value) || 0);
              if (draftMarksDisplay === "paper") onSetDraftSplit(total, total, 0);
              else onSetDraftSplit(total, draftMax, total - draftMax);
            }}
          />
          <Input
            label={t("examsHub.passOutOf")}
            type="number"
            min={0}
            max={draftEntryOutOf}
            value={draftPassMarks}
            onChange={(e) => {
              setDraftPassTouched(true);
              setDraftPassMarks(Math.max(0, Number(e.target.value) || 0));
            }}
          />
        </div>

        <div className={cn("grid gap-3", draftMarksDisplay !== "paper" && "sm:grid-cols-2")}>
          <Input
            label={t("examsHub.paperOutOf")}
            type="number"
            min={0}
            value={draftMax}
            onChange={(e) => {
              const paper = Math.max(0, Number(e.target.value) || 0);
              if (draftMarksDisplay === "paper") onSetDraftSplit(paper, paper, 0);
              else onSetDraftSplit(draftTotalMax, paper, draftTotalMax - paper);
            }}
          />
          {draftMarksDisplay !== "paper" && (
            <Input
              label={t("examsHub.teacherOutOf")}
              type="number"
              min={0}
              value={draftInternalMax}
              onChange={(e) => {
                const internal = Math.max(0, Number(e.target.value) || 0);
                onSetDraftSplit(draftTotalMax, draftTotalMax - internal, internal);
              }}
            />
          )}
        </div>

        {!splitValid && (
          <p className="examhub-warn">
            {t("examsHub.splitError", {
              paper: draftMax,
              internal: draftInternalMax,
              sum: draftMax + draftInternalMax,
              total: draftTotalMax,
            })}
          </p>
        )}
        {!passMarksValid && (
          <p className="examhub-warn">
            {t("examsHub.passError", { pass: draftPassMarks, max: draftEntryOutOf })}
          </p>
        )}

        <div className="subhub__modal-actions">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            onClick={onConfirmAdd}
            disabled={saving || !splitValid || !passMarksValid}
          >
            {saving ? <Spinner size="sm" /> : <Plus className="h-3.5 w-3.5" />}
            {t("examsHub.addExam")}
          </Button>
        </div>
      </div>
    </InfoModal>
  );
}

export function DeleteExamModal({
  isOpen,
  target,
  totalTemplateCount,
  onClose,
  onConfirm,
  t,
}: {
  isOpen: boolean;
  target: TemplateItem | null;
  totalTemplateCount: number;
  onClose: () => void;
  onConfirm: () => void;
  t: TFunc;
}) {
  return (
    <InfoModal isOpen={isOpen} onClose={onClose} title={t("examsHub.deleteTitle")} eyebrow="પુષ્ટિ કરો">
      <div className="subhub__modal-form space-y-3">
        {target?.role === "final" && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 font-semibold">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              આ અંતિમ પરીક્ષા છે. Delete કરો તો છેલ્લી general exam ને આપમેળે અંતિમ (Final) બનાવાશે.
            </span>
          </div>
        )}
        <p className="text-sm font-medium text-slate-700">
          {t("examsHub.deleteConfirm", {
            name: target?.labelGu || target?.labelEn || "—",
          })}
        </p>
        {totalTemplateCount <= 1 && (
          <p className="examhub-warn">
            ઓછામાં ઓછી એક પરીક્ષા હોવી જ જોઈએ. Delete ન થઈ શકે.
          </p>
        )}
        <div className="subhub__modal-actions">
          <Button type="button" variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={onConfirm}
            disabled={totalTemplateCount <= 1}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t("common.delete")}
          </Button>
        </div>
      </div>
    </InfoModal>
  );
}

export function ClassExamInspectorModal({
  classRow,
  stats,
  templateCount,
  applyingTemplate,
  onClose,
  onEditTerm,
  onAddExamForClass,
  onApplyTemplateToClass,
  onRemoveTerm,
  removingTermKey,
  onSubjectsSaved,
}: {
  classRow: ClassExamRow | null;
  stats: ClassOverviewStats | null;
  templateCount: number;
  applyingTemplate: boolean;
  onClose: () => void;
  onEditTerm: (row: ClassExamRow, term: TemplateItem) => void;
  onAddExamForClass: (row: ClassExamRow) => void;
  onApplyTemplateToClass: (row: ClassExamRow) => void;
  /** Juni alag Computer pariksha aa class mathi kadho */
  onRemoveTerm?: (row: ClassExamRow, term: TemplateItem) => void;
  removingTermKey?: string | null;
  onSubjectsSaved?: () => void;
}) {
  const [confirmTerm, setConfirmTerm] = useState<TemplateItem | null>(null);
  const [tab, setTab] = useState<"subjects" | "exams">("subjects");
  useEffect(() => {
    setTab("subjects");
    setConfirmTerm(null);
  }, [classRow?.id]);
  if (!classRow) return null;
  const terms = classRow.termsList || [];
  const generalTerms = terms.filter((x) => !isComputerItem(x));
  const confirmStats = confirmTerm
    ? stats?.terms.find((t) => t.key === confirmTerm.key)
    : undefined;
  const confirmEntered =
    (confirmStats?.counts.passed ?? 0) + (confirmStats?.counts.failed ?? 0);
  const subjectCount = classRow.subjectCount ?? 0;

  return (
    <>
    <InfoModal
      isOpen={Boolean(classRow)}
      onClose={onClose}
      title={`${classRow.name} · વર્ગ સેટઅપ`}
      eyebrow={`ધો. ${classRow.standard}-${classRow.section} · ${classRow.academicYear}`}
      wide
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="text-[10px] font-bold text-slate-500">વિદ્યાર્થીઓ</div>
            <div className="mt-0.5 text-base font-black text-slate-900 flex items-center gap-1.5">
              <Users className="h-4 w-4 text-teal-600" />
              {classRow._count.students}
            </div>
          </div>
          <div className="rounded-xl border border-violet-200 bg-violet-50/70 p-3">
            <div className="text-[10px] font-bold text-violet-800">વિષયો</div>
            <div className="mt-0.5 text-base font-black text-violet-950 flex items-center gap-1.5">
              <BookOpen className="h-4 w-4 text-violet-600" />
              {subjectCount}
            </div>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
            <div className="text-[10px] font-bold text-sky-800">સેટ કરેલ પરીક્ષા</div>
            <div className="mt-0.5 text-base font-black text-sky-950">{terms.length} ટર્મ</div>
          </div>
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3">
            <div className="text-[10px] font-bold text-indigo-800">સત્ર કુલ ગુણ</div>
            <div className="mt-0.5 text-base font-black text-indigo-950">
              {classRow.totalOutOf} ગુણ
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={() => setTab("subjects")}
            className={cn(
              "flex-1 min-w-[140px] rounded-lg px-3 py-2 text-xs font-black transition",
              tab === "subjects"
                ? "bg-white text-violet-900 shadow-sm border border-violet-200"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            1. વિષયો + કુલ ગુણ
          </button>
          <button
            type="button"
            onClick={() => setTab("exams")}
            className={cn(
              "flex-1 min-w-[140px] rounded-lg px-3 py-2 text-xs font-black transition",
              tab === "exams"
                ? "bg-white text-sky-900 shadow-sm border border-sky-200"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            2. પરીક્ષા + પાસ માર્ક્સ
          </button>
        </div>

        {tab === "subjects" ? (
          <ClassSubjectsPanel
            classId={classRow.id}
            embedded
            onSaved={onSubjectsSaved}
          />
        ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-black text-slate-800 uppercase tracking-wide">
              વર્ગની બધી પરીક્ષાઓ અને પાસ માર્ક્સ
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {templateCount > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={applyingTemplate}
                  onClick={() => onApplyTemplateToClass(classRow)}
                >
                  {applyingTemplate ? <Spinner size="sm" /> : <Layers className="h-3.5 w-3.5" />}
                  આખું ટેમ્પ્લેટ લાગુ કરો
                </Button>
              )}
              <Button type="button" size="sm" onClick={() => onAddExamForClass(classRow)}>
                <Plus className="h-3.5 w-3.5" />
                પરીક્ષા ઉમેરો
              </Button>
            </div>
          </div>

          {terms.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs font-semibold text-slate-600">
              આ વર્ગમાં હજી કોઈ પરીક્ષા સેટ નથી. &ldquo;પરીક્ષા ઉમેરો&rdquo; અથવા &ldquo;આખું ટેમ્પ્લેટ લાગુ કરો&rdquo; પર ક્લિક કરો.
            </div>
          ) : (
            <div className="space-y-2">
              {terms.map((term) => {
                const termStats = stats?.terms.find((t) => t.key === term.key);
                const passMarks =
                  term.passMarks ??
                  requiredMarksForTotal(
                    term.marksDisplay === "total" ? term.totalMax : term.maxMarks,
                  );
                const entered =
                  (termStats?.counts.passed ?? 0) + (termStats?.counts.failed ?? 0);
                const totalSt = termStats?.counts.total ?? classRow._count.students;
                return (
                  <div
                    key={term.key}
                    className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-black text-slate-900">
                          {term.labelGu || term.labelEn}
                        </span>
                        {term.role === "final" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            <Star className="h-2.5 w-2.5" /> Final
                          </span>
                        )}
                        {isComputerItem(term) && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                            <Monitor className="h-2.5 w-2.5" /> Computer
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-600 tabular-nums">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5">
                          કુલ {term.totalMax}
                        </span>
                        {(term.internalMax ?? 0) > 0 && (
                          <span className="rounded bg-amber-50 text-amber-800 px-1.5 py-0.5">
                            પેપર {term.maxMarks} + આંતરિક {term.internalMax}
                          </span>
                        )}
                        <span className="rounded bg-emerald-50 text-emerald-800 px-1.5 py-0.5">
                          પાસ {passMarks}
                        </span>
                        {termStats && (
                          <span className="rounded bg-indigo-50 text-indigo-800 px-1.5 py-0.5">
                            એન્ટ્રી {entered}/{totalSt} · પાસ {termStats.counts.passPercent}%
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onEditTerm(classRow, term)}
                      >
                        <Pencil className="h-3 w-3" />
                        ગુણ બદલો
                      </Button>
                      <Link
                        href={`/results/term?classId=${classRow.id}&term=${encodeURIComponent(term.key)}`}
                      >
                        <Button type="button" size="sm" variant="outline">
                          <ClipboardCheck className="h-3 w-3 text-teal-700" />
                          માર્ક્સ એન્ટ્રી
                        </Button>
                      </Link>
                      {isComputerItem(term) && onRemoveTerm && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={removingTermKey === term.key}
                          onClick={() => setConfirmTerm(term)}
                          className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                          title="આ અલગ કોમ્પ્યુટર પરીક્ષા આ વર્ગમાંથી કાઢી નાખો"
                        >
                          {removingTermKey === term.key ? (
                            <Spinner size="sm" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                          કાઢો
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* Direct Links Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            {generalTerms.length > 0 && (
              <Link href={`/results/pass-fail?classId=${classRow.id}`}>
                <Button type="button" variant="outline" size="sm">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-indigo-700" />
                  પાસ / નાપાસ પત્રક
                  <ExternalLink className="h-3 w-3" />
                </Button>
              </Link>
            )}
            <Link href="/exam-seat-numbers">
              <Button type="button" variant="outline" size="sm">
                <Armchair className="h-3.5 w-3.5 text-amber-700" />
                બેઠક નંબર
              </Button>
            </Link>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            બંધ કરો
          </Button>
        </div>
      </div>
    </InfoModal>

    {/* Computer pariksha kadhva mate confirm */}
    <InfoModal
      isOpen={Boolean(confirmTerm)}
      onClose={() => setConfirmTerm(null)}
      title="કોમ્પ્યુટર પરીક્ષા કાઢો?"
    >
      <div className="space-y-3">
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
          <div className="text-sm text-red-900">
            <p className="font-bold">
              &ldquo;{confirmTerm?.labelGu || confirmTerm?.labelEn}&rdquo;{" "}
              {classRow.name} માંથી નીકળી જશે.
            </p>
            {confirmEntered > 0 ? (
              <p className="mt-1 text-red-800">
                આ પરીક્ષામાં <b>{confirmEntered} વિદ્યાર્થીઓના ગુણ</b> નાખેલા
                છે. પરીક્ષા કાઢશો તો એ ગુણ હવે દેખાશે નહીં — પણ ડેટા
                ડેટાબેઝમાં સુરક્ષિત રહેશે, ડિલીટ થશે નહીં.
              </p>
            ) : (
              <p className="mt-1 text-red-800">
                આ પરીક્ષામાં હજી ગુણ નાખેલા નથી.
              </p>
            )}
            <p className="mt-1 text-red-800">
              કોમ્પ્યુટર વિષય મુખ્ય પરીક્ષાઓમાં ચાલુ રહેશે. આ ક્રિયા ફક્ત આ જ
              વર્ગ માટે છે.
            </p>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmTerm(null)}
          >
            ના, રહેવા દો
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={!confirmTerm || removingTermKey === confirmTerm?.key}
            onClick={() => {
              if (confirmTerm && onRemoveTerm) {
                onRemoveTerm(classRow, confirmTerm);
              }
              setConfirmTerm(null);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            હા, કાઢી નાખો
          </Button>
        </div>
      </div>
    </InfoModal>
    </>
  );
}
