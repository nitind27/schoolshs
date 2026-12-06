"use client";

import { useState, useCallback, useEffect, Suspense, useRef, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { CertificatePrintShell } from "@/components/certificates/certificate-print-shell";
import { CertificateFilters } from "@/components/certificates/certificate-filters";
import type { LCData } from "@/components/certificates/leaving-certificate";
import { formatToday } from "@/lib/certificates/date-to-words";
import { SAMPLE_LC } from "@/lib/certificates/sample-data";
import {
  lcBirthPlaceEn,
  lcBirthPlaceGu,
  lcGuText,
  lcMotherEn,
  lcMotherGu,
  lcNameEn,
  lcNameGu,
  lcReligionCasteEn,
  lcReligionCasteGu,
  type LCPrintText,
} from "@/lib/certificates/lc-bilingual";
import { getCertificateViewForType } from "@/lib/certificates/resolve-pack";
import { useSchoolFeatures } from "@/components/school/use-school-features";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { useT } from "@/i18n/locale-provider";
import { studentListName } from "@/lib/student-names";
import { PageLoader } from "@/components/ui/loader";
import { DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";
import type { LCExtraFields } from "@/lib/certificates/lc-draft";
import { Check, Loader2, RotateCcw, AlertCircle } from "lucide-react";

type ExtraFields = LCExtraFields;

const DEFAULT_EXTRA: ExtraFields = {
  reason: "Further Education",
  progress: "Good",
  conduct: "Good",
  leavingDate: "",
  sscExam: "2026",
  sscSeatNo: "",
  remarks: "",
  outwardNo: "",
};

/** Maps direct inline LC field keys back into print/extra state so edits stay 2-way synced. */
const DIRECT_TO_PRINT_KEY: Record<string, keyof LCPrintText> = {
  nameEn: "nameEn",
  nameGu: "nameGu",
  casteEn: "religionCasteEn",
  religionCasteEn: "religionCasteEn",
  casteGu: "religionCasteGu",
  religionCasteGu: "religionCasteGu",
  motherEn: "motherEn",
  motherGu: "motherGu",
  birthEn: "birthPlaceEn",
  birthPlaceEn: "birthPlaceEn",
  birthGu: "birthPlaceGu",
  birthPlaceGu: "birthPlaceGu",
  lastEn: "lastSchoolEn",
  lastSchoolEn: "lastSchoolEn",
  lastGu: "lastSchoolGu",
  lastSchoolGu: "lastSchoolGu",
  reasonGu: "reasonGu",
  progressGu: "progressGu",
  conductGu: "conductGu",
  remarksGu: "remarksGu",
};

const DIRECT_TO_EXTRA_KEY: Record<string, keyof ExtraFields> = {
  reasonEn: "reason",
  progressEn: "progress",
  conductEn: "conduct",
  remarksEn: "remarks",
  leaving: "leavingDate",
  leavingDate: "leavingDate",
  outwardNo: "outwardNo",
  sscExam: "sscExam",
  sscSeatNo: "sscSeatNo",
};

type SaveState = "idle" | "saving" | "saved" | "error";

function seedPrintFromStudent(s: LCData["student"], extra: ExtraFields): LCPrintText {
  return {
    nameEn: lcNameEn(s),
    nameGu: lcNameGu(s),
    religionCasteEn: lcReligionCasteEn(s),
    religionCasteGu: lcReligionCasteGu(s),
    motherEn: lcMotherEn(s),
    motherGu: lcMotherGu(s),
    birthPlaceEn: lcBirthPlaceEn(s),
    birthPlaceGu: lcBirthPlaceGu(s),
    reasonGu: lcGuText(extra.reason),
    progressGu: lcGuText(extra.progress),
    conductGu: lcGuText(extra.conduct),
    remarksGu: lcGuText(extra.remarks),
  };
}

function LCContent() {
  const t = useT();
  const searchParams = useSearchParams();
  const { formats, letterhead, ready } = useSchoolFeatures();

  // Prefer Super Admin assigned pack; fall back to school code pack (403/404/405)
  const packId = useMemo(() => {
    const assigned = formats?.certificates?.trim();
    if (assigned && assigned !== "default") return assigned;
    const code = (letterhead?.code || letterhead?.udiseCode || "").trim();
    if (code === "24261004403" || code === "24261004404" || code === "24261004405") {
      return code;
    }
    return assigned || "default";
  }, [formats?.certificates, letterhead?.code, letterhead?.udiseCode]);

  // Lock pack once resolved so a late features refetch cannot remount the LC mid-edit.
  // Allow one upgrade from "default" → Songadh pack if letterhead arrives after first paint.
  const [stablePackId, setStablePackId] = useState(packId);
  useEffect(() => {
    if (!ready) return;
    const songadh =
      packId === "24261004403" || packId === "24261004404" || packId === "24261004405";
    setStablePackId((prev) => {
      if (!prev || prev === "default") {
        if (songadh || packId !== "default") return packId;
        return prev || packId;
      }
      return prev;
    });
  }, [ready, packId]);

  const LeavingCertificateView = useMemo(
    () =>
      getCertificateViewForType(stablePackId, "lc") as React.ComponentType<{
        data: LCData;
        directOverrides?: Record<string, string>;
        onDirectFieldChange?: (key: string, value: string) => void;
        onDirectFieldCommit?: () => void;
        onResetAll?: () => void;
      }>,
    [stablePackId],
  );

  const lockedStudentId = searchParams.get("studentId") || "";
  const [filters, setFilters] = useState({
    classId: "",
    standard: "",
    section: "",
    academicYear: searchParams.get("academicYear") || DEFAULT_ACADEMIC_YEAR,
    studentId: lockedStudentId,
    month: "1",
    year: String(new Date().getFullYear()),
  });
  const [students, setStudents] = useState<
    {
      id: string;
      firstName: string;
      surname: string;
      firstNameGu?: string | null;
      surnameGu?: string | null;
      grNumber?: string | null;
    }[]
  >([]);
  const [source, setSource] = useState<"none" | "preview" | "live">("none");
  const [lcData, setLcData] = useState<LCData | null>(null);
  const [extra, setExtra] = useState<ExtraFields>({ ...DEFAULT_EXTRA });
  const [print, setPrint] = useState<LCPrintText>({});
  const [directFields, setDirectFields] = useState<Record<string, string>>({});
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const autoLoadedRef = useRef(false);

  const activeStudentId = source === "live" ? lcData?.student?.id || "" : "";
  const extraRef = useRef(extra);
  extraRef.current = extra;
  const printRef = useRef(print);
  printRef.current = print;
  const directFieldsRef = useRef(directFields);
  directFieldsRef.current = directFields;
  const activeStudentIdRef = useRef(activeStudentId);
  activeStudentIdRef.current = activeStudentId;
  const pendingSaveRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uiSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushUiFromRefs = useCallback(() => {
    setExtra({ ...extraRef.current });
    setPrint({ ...printRef.current });
    setDirectFields({ ...directFieldsRef.current });
  }, []);

  const scheduleUiSync = useCallback(() => {
    if (uiSyncTimerRef.current) clearTimeout(uiSyncTimerRef.current);
    uiSyncTimerRef.current = setTimeout(() => {
      uiSyncTimerRef.current = null;
      flushUiFromRefs();
    }, 320);
  }, [flushUiFromRefs]);

  const persistDraft = useCallback(async (opts?: { keepalive?: boolean }) => {
    const sid = activeStudentIdRef.current;
    if (!sid) return;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingSaveRef.current = false;
    if (!opts?.keepalive) setSaveState("saving");
    try {
      const res = await fetch("/api/certificates/lc-draft", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        keepalive: opts?.keepalive,
        body: JSON.stringify({
          studentId: sid,
          extra: extraRef.current,
          print: printRef.current,
          fields: directFieldsRef.current,
        }),
      });
      if (!res.ok) throw new Error("Save failed");
      if (activeStudentIdRef.current === sid && !pendingSaveRef.current && !opts?.keepalive) {
        setSaveState("saved");
        // Keep sidebar in sync after a successful save without thrashing mid-keystroke.
        if (!uiSyncTimerRef.current) flushUiFromRefs();
      }
    } catch {
      if (activeStudentIdRef.current === sid && !opts?.keepalive) {
        setSaveState("error");
      }
    }
  }, [flushUiFromRefs]);

  const scheduleAutoSave = useCallback(() => {
    if (!activeStudentIdRef.current) return;
    pendingSaveRef.current = true;
    setSaveState("saving");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void persistDraft();
    }, 450);
  }, [persistDraft]);

  const flushAutoSave = useCallback(
    (keepalive = false) => {
      if (!activeStudentIdRef.current) return;
      if (uiSyncTimerRef.current) {
        clearTimeout(uiSyncTimerRef.current);
        uiSyncTimerRef.current = null;
        flushUiFromRefs();
      }
      if (!pendingSaveRef.current) return;
      void persistDraft({ keepalive });
    },
    [persistDraft, flushUiFromRefs],
  );

  useEffect(() => {
    const onBeforeUnload = () => flushAutoSave(true);
    const onPageHide = () => flushAutoSave(true);
    const onBeforePrint = () => flushAutoSave(false);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushAutoSave(true);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeprint", onBeforePrint);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (uiSyncTimerRef.current) clearTimeout(uiSyncTimerRef.current);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeprint", onBeforePrint);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [flushAutoSave]);

  const updateExtra = useCallback(
    (patch: Partial<ExtraFields>) => {
      const prev = extraRef.current;
      const next = { ...prev, ...patch };
      extraRef.current = next;
      setExtra(next);

      // Keep corresponding Gujarati print text in sync unless user already customized it
      const printPatch: Partial<LCPrintText> = {};
      if ("reason" in patch) {
        const prevAuto = lcGuText(prev.reason);
        if (!printRef.current.reasonGu || printRef.current.reasonGu === prevAuto) {
          printPatch.reasonGu = lcGuText(next.reason);
        }
        directFieldsRef.current = { ...directFieldsRef.current, reasonEn: next.reason };
      }
      if ("progress" in patch) {
        const prevAuto = lcGuText(prev.progress);
        if (!printRef.current.progressGu || printRef.current.progressGu === prevAuto) {
          printPatch.progressGu = lcGuText(next.progress);
        }
        directFieldsRef.current = { ...directFieldsRef.current, progressEn: next.progress };
      }
      if ("conduct" in patch) {
        const prevAuto = lcGuText(prev.conduct);
        if (!printRef.current.conductGu || printRef.current.conductGu === prevAuto) {
          printPatch.conductGu = lcGuText(next.conduct);
        }
        directFieldsRef.current = { ...directFieldsRef.current, conductEn: next.conduct };
      }
      if ("remarks" in patch) {
        const prevAuto = lcGuText(prev.remarks);
        if (!printRef.current.remarksGu || printRef.current.remarksGu === prevAuto) {
          printPatch.remarksGu = lcGuText(next.remarks);
        }
        directFieldsRef.current = { ...directFieldsRef.current, remarksEn: next.remarks };
      }
      if ("leavingDate" in patch) {
        directFieldsRef.current = { ...directFieldsRef.current, leaving: next.leavingDate };
      }
      if ("outwardNo" in patch) {
        directFieldsRef.current = { ...directFieldsRef.current, outwardNo: next.outwardNo };
      }
      if ("sscExam" in patch) {
        directFieldsRef.current = { ...directFieldsRef.current, sscExam: next.sscExam };
      }
      if ("sscSeatNo" in patch) {
        directFieldsRef.current = { ...directFieldsRef.current, sscSeatNo: next.sscSeatNo };
      }
      if (Object.keys(printPatch).length > 0) {
        const nextPrint = { ...printRef.current, ...printPatch };
        printRef.current = nextPrint;
        setPrint(nextPrint);
      }
      setDirectFields({ ...directFieldsRef.current });

      scheduleAutoSave();
    },
    [scheduleAutoSave],
  );

  const setPrintField = useCallback(
    (key: keyof LCPrintText, value: string) => {
      const next = { ...printRef.current, [key]: value };
      printRef.current = next;
      setPrint(next);
      // Mirror into fields draft so certificate reload always restores print edits.
      const mirrorKey =
        key === "religionCasteEn"
          ? "casteEn"
          : key === "religionCasteGu"
            ? "casteGu"
            : key === "birthPlaceEn"
              ? "birthEn"
              : key === "birthPlaceGu"
                ? "birthGu"
                : key === "lastSchoolEn"
                  ? "lastEn"
                  : key === "lastSchoolGu"
                    ? "lastGu"
                    : key;
      directFieldsRef.current = { ...directFieldsRef.current, [mirrorKey]: value };
      setDirectFields({ ...directFieldsRef.current });
      scheduleAutoSave();
    },
    [scheduleAutoSave],
  );

  const handleDirectFieldChange = useCallback(
    (key: string, value: string) => {
      // Always persist every certificate line in fieldsJson (labels + values).
      const nextDirect = { ...directFieldsRef.current, [key]: value };
      directFieldsRef.current = nextDirect;

      const printKey = DIRECT_TO_PRINT_KEY[key];
      if (printKey) {
        printRef.current = { ...printRef.current, [printKey]: value };
      }
      const extraKey = DIRECT_TO_EXTRA_KEY[key];
      if (extraKey) {
        extraRef.current = { ...extraRef.current, [extraKey]: value };
      }

      // Debounce React state that flows back as props — prevents full LC remount/jump.
      scheduleUiSync();
      scheduleAutoSave();
    },
    [scheduleAutoSave, scheduleUiSync],
  );

  const handleResetSaved = useCallback(async () => {
    const student = lcData?.student;
    if (!student?.id || source !== "live") return;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (uiSyncTimerRef.current) {
      clearTimeout(uiSyncTimerRef.current);
      uiSyncTimerRef.current = null;
    }
    pendingSaveRef.current = false;
    const baseExtra: ExtraFields = { ...DEFAULT_EXTRA };
    const basePrint = seedPrintFromStudent(student, baseExtra);
    extraRef.current = baseExtra;
    printRef.current = basePrint;
    directFieldsRef.current = {};
    setExtra(baseExtra);
    setPrint(basePrint);
    setDirectFields({});
    setSaveState("idle");
    try {
      await fetch(`/api/certificates/lc-draft?studentId=${encodeURIComponent(student.id)}`, {
        method: "DELETE",
      });
    } catch {
      // ignore reset network errors
    }
  }, [lcData, source]);

  const lockedLabel = useMemo(() => {
    const s = students.find((x) => x.id === lockedStudentId) || lcData?.student;
    if (!s) return "";
    const name = studentListName(s as Parameters<typeof studentListName>[0]);
    const gr = s.grNumber ? `GR ${s.grNumber}` : "";
    return [gr, name].filter(Boolean).join(" · ");
  }, [students, lcData, lockedStudentId]);

  const showPreview = useCallback(() => {
    const nextExtra: ExtraFields = {
      reason: SAMPLE_LC.reason || "Further Education",
      progress: SAMPLE_LC.progress || "Good",
      conduct: SAMPLE_LC.conduct || "Good",
      leavingDate: SAMPLE_LC.leavingDate || "",
      sscExam: SAMPLE_LC.sscExam || "2026",
      sscSeatNo: SAMPLE_LC.sscSeatNo || "",
      remarks: SAMPLE_LC.remarks || "",
      outwardNo: SAMPLE_LC.outwardNo || SAMPLE_LC.serialNo || "",
    };
    setExtra(nextExtra);
    setPrint(seedPrintFromStudent(SAMPLE_LC.student, nextExtra));
    setDirectFields({});
    setSaveState("idle");
    setSource("preview");
  }, []);

  useEffect(() => {
    if (searchParams.get("preview") === "1") showPreview();
  }, [searchParams, showPreview]);

  const load = useCallback(async () => {
    flushAutoSave(false);
    const params = new URLSearchParams({ type: "students" });
    const sid = lockedStudentId || filters.studentId;
    if (sid) {
      params.set("studentId", sid);
    } else {
      if (filters.classId) params.set("classId", filters.classId);
      if (filters.standard) params.set("standard", filters.standard);
      if (filters.section) params.set("section", filters.section);
    }
    const res = await fetch(`/api/certificates?${params}`);
    const data = await res.json();
    const list = data.students || [];
    setStudents(list);
    const s = sid ? list.find((x: { id: string }) => x.id === sid) : list[0];
    if (s) {
      let draft: { extra?: Partial<ExtraFields>; print?: LCPrintText; fields?: Record<string, string> } | null = null;
      try {
        const draftRes = await fetch(`/api/certificates/lc-draft?studentId=${encodeURIComponent(s.id)}`);
        if (draftRes.ok) {
          const draftJson = await draftRes.json();
          draft = draftJson.draft || null;
        }
      } catch {
        draft = null;
      }

      const nextExtra: ExtraFields = {
        ...DEFAULT_EXTRA,
        ...(draft?.extra || {}),
      };
      const nextPrint: LCPrintText = {
        ...seedPrintFromStudent(s, nextExtra),
        ...(draft?.print || {}),
      };
      const nextDirect = draft?.fields || {};

      extraRef.current = nextExtra;
      printRef.current = nextPrint;
      directFieldsRef.current = nextDirect;
      pendingSaveRef.current = false;

      setExtra(nextExtra);
      setPrint(nextPrint);
      setDirectFields(nextDirect);
      setSaveState(draft ? "saved" : "idle");

      setLcData({
        student: s,
        serialNo: data.lcSerialNo || "",
        issueDate: formatToday(),
        leavingDate: nextExtra.leavingDate || formatToday(),
        reason: nextExtra.reason,
        progress: nextExtra.progress,
        conduct: nextExtra.conduct,
        remarks: nextExtra.remarks,
        outwardNo: nextExtra.outwardNo || data.lcSerialNo || "",
        sscExam: nextExtra.sscExam,
        sscSeatNo: nextExtra.sscSeatNo,
        studyingStandard: `Std ${s.standard}-${s.section}`,
        apaarId: s.apaarId || "",
      });
      setSource("live");
      // Keep student dropdown in sync (class load → first student, or locked/picked id).
      setFilters((f) => (f.studentId === s.id ? f : { ...f, studentId: s.id }));
    }
  }, [
    filters.classId,
    filters.standard,
    filters.section,
    filters.studentId,
    lockedStudentId,
    flushAutoSave,
  ]);

  useEffect(() => {
    if (!lockedStudentId || autoLoadedRef.current) return;
    autoLoadedRef.current = true;
    void load();
  }, [lockedStudentId, load]);

  const displayData = source === "preview" ? SAMPLE_LC : lcData;
  const isPreview = source === "preview";

  if (!ready) {
    return <PageLoader label="Loading certificate format…" />;
  }

  return (
    <CertificatePrintShell
      title={t("certificates.lcTitle")}
      isPreview={isPreview}
      onPreview={showPreview}
      onExitPreview={() => setSource(lcData ? "live" : "none")}
      canPrint={!!displayData}
      printMargin={stablePackId === "24261004403" || stablePackId === "24261004404" ? "5mm" : "6mm"}
      packId={stablePackId}
    >
      <p className="no-print text-xs text-violet-700 mb-2 font-medium">
        Format pack: <span className="font-mono">{stablePackId}</span>
        {stablePackId === "24261004403" || stablePackId === "24261004404"
          ? " · Upper Primary LC (scan layout)"
          : null}
      </p>
      <CertificateFilters
        value={filters}
        onChange={setFilters}
        onLoad={load}
        showStudent={!lockedStudentId}
        students={students}
        lockedStudentId={lockedStudentId || undefined}
        lockedStudentLabel={lockedLabel}
      />
      <div className="no-print grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <DateField
            label={t("certificates.leavingDate")}
            value={extra.leavingDate}
            onChange={(v) => updateExtra({ leavingDate: v })}
            outputFormat="dmy-slash"
          />
        </div>
        <div>
          <label className="text-sm font-medium">{t("certificates.reason")}</label>
          <Input value={extra.reason} onChange={(e) => updateExtra({ reason: e.target.value })} />
        </div>
        <div>
          <label className="text-sm font-medium">{t("certificates.progress")}</label>
          <Input value={extra.progress} onChange={(e) => updateExtra({ progress: e.target.value })} />
        </div>
        <div>
          <label className="text-sm font-medium">{t("certificates.conduct")}</label>
          <Input value={extra.conduct} onChange={(e) => updateExtra({ conduct: e.target.value })} />
        </div>
        <div>
          <label className="text-sm font-medium">Remarks / વિશેષ નોંધ</label>
          <Input value={extra.remarks} onChange={(e) => updateExtra({ remarks: e.target.value })} />
        </div>
        <div>
          <label className="text-sm font-medium">School Outward No.</label>
          <Input
            value={extra.outwardNo}
            onChange={(e) => updateExtra({ outwardNo: e.target.value })}
            placeholder="જાવક નંબર"
          />
        </div>
        <div>
          <label className="text-sm font-medium">{t("certificates.sscExam")}</label>
          <Input
            value={extra.sscExam}
            onChange={(e) => updateExtra({ sscExam: e.target.value })}
            placeholder="2026"
          />
        </div>
        <div>
          <label className="text-sm font-medium">{t("certificates.sscSeatNo")}</label>
          <Input
            value={extra.sscSeatNo}
            onChange={(e) => updateExtra({ sscSeatNo: e.target.value })}
            placeholder="Seat No."
          />
        </div>
      </div>
      {displayData ? (
        <div className="no-print mb-6 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-amber-950">{t("certificates.printEditTitle")}</h3>
              <p className="mt-0.5 text-xs text-amber-800">{t("certificates.printEditHint")}</p>
            </div>
            {source === "live" ? (
              <div className="flex items-center gap-2">
                {saveState === "saving" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-1 text-xs font-medium text-amber-900">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Auto-saving…
                  </span>
                ) : saveState === "saved" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-1 text-xs font-medium text-emerald-800">
                    <Check className="h-3 w-3" />
                    Auto-saved
                  </span>
                ) : saveState === "error" ? (
                  <button
                    type="button"
                    onClick={() => void persistDraft()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-red-100 border border-red-300 px-2.5 py-1 text-xs font-medium text-red-800 hover:bg-red-200"
                  >
                    <AlertCircle className="h-3 w-3" />
                    Save failed · Retry
                  </button>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-white/80 border border-amber-200 px-2.5 py-1 text-xs text-amber-800">
                    Auto-save active
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void handleResetSaved()}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 transition-colors"
                  title="Reset saved LC edits back to student profile"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>
            ) : null}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Input
              label={t("certificates.nameEn")}
              value={print.nameEn || ""}
              onChange={(e) => setPrintField("nameEn", e.target.value)}
            />
            <Input
              label={t("certificates.nameGu")}
              className="font-gujarati"
              value={print.nameGu || ""}
              onChange={(e) => setPrintField("nameGu", e.target.value)}
            />
            <Input
              label={t("certificates.religionCasteEn")}
              value={print.religionCasteEn || ""}
              onChange={(e) => setPrintField("religionCasteEn", e.target.value)}
            />
            <Input
              label={t("certificates.religionCasteGu")}
              className="font-gujarati"
              value={print.religionCasteGu || ""}
              onChange={(e) => setPrintField("religionCasteGu", e.target.value)}
            />
            <Input
              label={t("certificates.motherEn")}
              value={print.motherEn || ""}
              onChange={(e) => setPrintField("motherEn", e.target.value)}
            />
            <Input
              label={t("certificates.motherGu")}
              className="font-gujarati"
              value={print.motherGu || ""}
              onChange={(e) => setPrintField("motherGu", e.target.value)}
            />
            <Input
              label={t("certificates.birthPlaceEn")}
              value={print.birthPlaceEn || ""}
              onChange={(e) => setPrintField("birthPlaceEn", e.target.value)}
            />
            <Input
              label={t("certificates.birthPlaceGu")}
              className="font-gujarati"
              value={print.birthPlaceGu || ""}
              onChange={(e) => setPrintField("birthPlaceGu", e.target.value)}
            />
            <Input
              label={t("certificates.reasonGu")}
              className="font-gujarati"
              value={print.reasonGu || ""}
              onChange={(e) => setPrintField("reasonGu", e.target.value)}
            />
            <Input
              label={t("certificates.progressGu")}
              className="font-gujarati"
              value={print.progressGu || ""}
              onChange={(e) => setPrintField("progressGu", e.target.value)}
            />
            <Input
              label={t("certificates.conductGu")}
              className="font-gujarati"
              value={print.conductGu || ""}
              onChange={(e) => setPrintField("conductGu", e.target.value)}
            />
            <Input
              label="વિશેષ નોંધ (ગુજરાતી)"
              className="font-gujarati"
              value={print.remarksGu || ""}
              onChange={(e) => setPrintField("remarksGu", e.target.value)}
            />
          </div>
        </div>
      ) : null}
      {displayData ? (
        <LeavingCertificateView
          key={`lc-${stablePackId}-${activeStudentId || "preview"}`}
          data={
            source === "preview"
              ? { ...SAMPLE_LC, print }
              : {
                  ...displayData,
                  leavingDate: extra.leavingDate || displayData.leavingDate,
                  reason: extra.reason,
                  progress: extra.progress,
                  conduct: extra.conduct,
                  remarks: extra.remarks,
                  outwardNo: extra.outwardNo || displayData.outwardNo,
                  sscExam: extra.sscExam,
                  sscSeatNo: extra.sscSeatNo,
                  print,
                }
          }
          directOverrides={source === "live" ? directFields : undefined}
          onDirectFieldChange={source === "live" ? handleDirectFieldChange : undefined}
          onDirectFieldCommit={
            source === "live"
              ? () => {
                  flushAutoSave(false);
                }
              : undefined
          }
          onResetAll={source === "live" ? () => void handleResetSaved() : undefined}
        />
      ) : (
        <p className="no-print text-slate-500 text-center py-12">{t("certificates.previewOrLoad")}</p>
      )}
    </CertificatePrintShell>
  );
}

export default function LCPage() {
  return (
    <Suspense>
      <LCContent />
    </Suspense>
  );
}
