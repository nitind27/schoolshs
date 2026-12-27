"use client";

import { useState, useCallback, useEffect, Suspense, useRef, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { CertificatePrintShell } from "@/components/certificates/certificate-print-shell";
import { CertificateFilters } from "@/components/certificates/certificate-filters";
import type { LCData } from "@/components/certificates/leaving-certificate";
import { dateToWords, formatToday } from "@/lib/certificates/date-to-words";
import { formatDateDMYSlash } from "@/lib/certificates/gujarati-date";
import { SAMPLE_LC } from "@/lib/certificates/sample-data";
import {
  isImplicitSongadhTapiBirth,
  isImplicitSongadhTapiPlace,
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
import { GujaratiImeInput } from "@/components/forms/gujarati-ime-input";
import { useT } from "@/i18n/locale-provider";
import { studentListName } from "@/lib/student-names";
import { PageLoader } from "@/components/ui/loader";
import { DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";
import type { LCExtraFields } from "@/lib/certificates/lc-draft";
import {
  AlertCircle,
  Calendar,
  Check,
  Clock,
  Edit3,
  History,
  Languages,
  Loader2,
  MapPin,
  Printer,
  RotateCcw,
  Save,
  User,
  X,
} from "lucide-react";

type ExtraFields = LCExtraFields;

type StudentChangeLine = { field: string; from: string; to: string };

type LcHistoryEntry = {
  id: string;
  createdAt: string;
  actorName: string;
  actorRole: string;
  action: string;
  summary: string;
  lines: StudentChangeLine[];
};

type LcHistoryPayload = {
  lastEdit: LcHistoryEntry | null;
  lastPrint: LcHistoryEntry | null;
  recentLogs: LcHistoryEntry[];
};

type EditorTab = "main" | "bilingual" | "history";

const DEFAULT_EXTRA: ExtraFields = {
  reason: "Further Education",
  progress: "Good",
  conduct: "Good",
  leavingDate: "",
  admissionDate: "",
  dateOfBirth: "",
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
  nativeEn: "nativeEn",
  nativeGu: "nativeGu",
  dobWordsEn: "dobWordsEn",
  dobWordsGu: "dobWordsGu",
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
  leaveEn: "leavingDate",
  admission: "admissionDate",
  admissionDate: "admissionDate",
  admEn: "admissionDate",
  dob: "dateOfBirth",
  outwardNo: "outwardNo",
  sscExam: "sscExam",
  sscSeatNo: "sscSeatNo",
};

type SaveState = "idle" | "saving" | "saved" | "error";

const REASON_PRESETS = [
  { en: "Further Education", gu: "આગળ અભ્યાસ" },
  { en: "Parent's Request", gu: "વાલીની વિનંતીથી" },
  { en: "Change of Residence", gu: "રહેઠાણ ફેરફાર" },
];

const QUALITY_PRESETS = [
  { en: "Good", gu: "સારી" },
  { en: "Very Good", gu: "ખૂબ સારી" },
  { en: "Excellent", gu: "ઉત્તમ" },
];

function formatHistoryDateTime(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    const dd = String(dt.getDate()).padStart(2, "0");
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const yyyy = dt.getFullYear();
    const time = dt.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
    return `${dd}/${mm}/${yyyy} · ${time}`;
  } catch {
    return iso;
  }
}

function seedPrintFromStudent(s: LCData["student"], extra: ExtraFields): LCPrintText {
  const dob = extra.dateOfBirth || s.dateOfBirth || "";
  const bpEn = lcBirthPlaceEn(s);
  const bpGu = lcBirthPlaceGu(s);
  return {
    nameEn: lcNameEn(s),
    nameGu: lcNameGu(s),
    religionCasteEn: lcReligionCasteEn(s),
    religionCasteGu: lcReligionCasteGu(s),
    motherEn: lcMotherEn(s),
    motherGu: lcMotherGu(s),
    birthPlaceEn: bpEn === "-" ? "" : bpEn,
    birthPlaceGu: bpGu === "-" ? "" : bpGu,
    // Keep Native Place explicitly blank by default until edited by admin
    nativeEn: "",
    nativeGu: "",
    dobWordsEn: dob ? dateToWords(dob, "en") : "",
    dobWordsGu: dob ? dateToWords(dob, "gu") : "",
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

  const packId = useMemo(() => {
    const assigned = formats?.certificates?.trim();
    if (assigned && assigned !== "default") return assigned;
    const code = (letterhead?.code || letterhead?.udiseCode || "").trim();
    if (code === "24261004403" || code === "24261004404" || code === "24261004405") {
      return code;
    }
    return assigned || "default";
  }, [formats?.certificates, letterhead?.code, letterhead?.udiseCode]);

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
  const [editorTab, setEditorTab] = useState<EditorTab>("main");
  const [history, setHistory] = useState<LcHistoryPayload>({
    lastEdit: null,
    lastPrint: null,
    recentLogs: [],
  });
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [printConfirmOpen, setPrintConfirmOpen] = useState(false);
  const [printSaving, setPrintSaving] = useState(false);
  const [printError, setPrintError] = useState("");

  const autoLoadedRef = useRef(false);
  const lastPrintLogAtRef = useRef(0);

  const activeStudentId = source === "live" ? lcData?.student?.id || "" : "";
  const extraRef = useRef(extra);
  extraRef.current = extra;
  const printRef = useRef(print);
  printRef.current = print;
  const directFieldsRef = useRef(directFields);
  directFieldsRef.current = directFields;
  const lcDataRef = useRef(lcData);
  lcDataRef.current = lcData;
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
    }, 280);
  }, [flushUiFromRefs]);

  const persistDraft = useCallback(
    async (opts?: { keepalive?: boolean; force?: boolean }): Promise<boolean> => {
      const sid = activeStudentIdRef.current;
      if (!sid) return true;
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
        const data = (await res.json().catch(() => ({}))) as {
          history?: LcHistoryPayload;
          student?: LCData["student"];
        };
        if (activeStudentIdRef.current === sid && !opts?.keepalive) {
          if (data.history) setHistory(data.history);
          if (data.student && lcDataRef.current) {
            setLcData((prev) => (prev ? { ...prev, student: { ...prev.student, ...data.student } } : prev));
          }
          if (!pendingSaveRef.current) {
            setSaveState("saved");
            setHasUnsavedChanges(false);
            if (!uiSyncTimerRef.current) flushUiFromRefs();
          }
        }
        return true;
      } catch {
        if (activeStudentIdRef.current === sid && !opts?.keepalive) {
          setSaveState("error");
        }
        return false;
      }
    },
    [flushUiFromRefs],
  );

  const scheduleAutoSave = useCallback(() => {
    if (!activeStudentIdRef.current) return;
    pendingSaveRef.current = true;
    setHasUnsavedChanges(true);
    setSaveState("saving");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void persistDraft();
    }, 450);
  }, [persistDraft]);

  const flushAutoSave = useCallback(
    async (keepalive = false) => {
      if (!activeStudentIdRef.current) return;
      if (uiSyncTimerRef.current) {
        clearTimeout(uiSyncTimerRef.current);
        uiSyncTimerRef.current = null;
        flushUiFromRefs();
      }
      if (!pendingSaveRef.current) return;
      await persistDraft({ keepalive });
    },
    [persistDraft, flushUiFromRefs],
  );

  const recordPrintEvent = useCallback(
    async (keepalive = false) => {
      const sid = activeStudentIdRef.current;
      if (!sid) return;
      const now = Date.now();
      if (now - lastPrintLogAtRef.current < 3000) return;
      lastPrintLogAtRef.current = now;
      await flushAutoSave(keepalive);

      const cur = lcDataRef.current;
      const ex = extraRef.current;
      const pr = printRef.current;
      try {
        const res = await fetch("/api/certificates/lc-draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive,
          body: JSON.stringify({
            action: "log_print",
            studentId: sid,
            packId: stablePackId,
            snapshot: {
              serialNo: cur?.serialNo || "",
              outwardNo: ex.outwardNo || cur?.outwardNo || "",
              issueDate: cur?.issueDate || formatToday(),
              leavingDate: formatDateDMYSlash(ex.leavingDate || cur?.leavingDate || ""),
              admissionDate: formatDateDMYSlash(ex.admissionDate || cur?.admissionDate || ""),
              nativeEn: pr.nativeEn || "",
              nativeGu: pr.nativeGu || "",
              dob: formatDateDMYSlash(ex.dateOfBirth || cur?.student?.dateOfBirth || ""),
              nameEn: pr.nameEn || "",
              nameGu: pr.nameGu || "",
            },
          }),
        });
        if (!keepalive && res.ok) {
          const data = (await res.json().catch(() => ({}))) as { history?: LcHistoryPayload };
          if (data.history && activeStudentIdRef.current === sid) {
            setHistory(data.history);
          }
        }
      } catch {
        // never block printing
      }
    },
    [flushAutoSave, stablePackId],
  );

  useEffect(() => {
    const onBeforeUnload = () => void flushAutoSave(true);
    const onPageHide = () => void flushAutoSave(true);
    const onBeforePrint = () => {
      void recordPrintEvent(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void flushAutoSave(true);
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
  }, [flushAutoSave, recordPrintEvent]);

  const updateExtra = useCallback(
    (patch: Partial<ExtraFields>) => {
      const prev = extraRef.current;
      const next = { ...prev, ...patch };
      if ("admissionDate" in patch) {
        next.admissionDate = formatDateDMYSlash(next.admissionDate);
      }
      if ("leavingDate" in patch) {
        next.leavingDate = formatDateDMYSlash(next.leavingDate);
      }
      if ("dateOfBirth" in patch) {
        next.dateOfBirth = formatDateDMYSlash(next.dateOfBirth);
      }
      extraRef.current = next;
      setExtra(next);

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
      if ("admissionDate" in patch) {
        directFieldsRef.current = { ...directFieldsRef.current, admission: next.admissionDate };
      }
      if ("dateOfBirth" in patch && next.dateOfBirth) {
        const enW = dateToWords(next.dateOfBirth, "en");
        const guW = dateToWords(next.dateOfBirth, "gu");
        printPatch.dobWordsEn = enW;
        printPatch.dobWordsGu = guW;
        const [d = "", m = "", y = ""] = next.dateOfBirth.split("/");
        directFieldsRef.current = {
          ...directFieldsRef.current,
          dob: next.dateOfBirth,
          dobDay: d,
          dobMonth: m,
          dobYear: y,
          dobWordsEn: enW,
          dobWordsGu: guW,
          dobWords: [enW, guW].filter(Boolean).join(" / "),
        };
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
        if (printPatch.reasonGu !== undefined) {
          directFieldsRef.current.reasonGu = printPatch.reasonGu;
        }
        if (printPatch.progressGu !== undefined) {
          directFieldsRef.current.progressGu = printPatch.progressGu;
        }
        if (printPatch.conductGu !== undefined) {
          directFieldsRef.current.conductGu = printPatch.conductGu;
        }
        if (printPatch.remarksGu !== undefined) {
          directFieldsRef.current.remarksGu = printPatch.remarksGu;
        }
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
      if (key === "dobWordsEn" || key === "dobWordsGu") {
        directFieldsRef.current.dobWords = [
          key === "dobWordsEn" ? value : next.dobWordsEn || "",
          key === "dobWordsGu" ? value : next.dobWordsGu || "",
        ]
          .filter(Boolean)
          .join(" / ");
      }
      setDirectFields({ ...directFieldsRef.current });
      scheduleAutoSave();
    },
    [scheduleAutoSave],
  );

  const handleDirectFieldChange = useCallback(
    (key: string, value: string) => {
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

      if (key === "dobDay" || key === "dobMonth" || key === "dobYear") {
        const d = (nextDirect.dobDay || "").trim();
        const m = (nextDirect.dobMonth || "").trim();
        const y = (nextDirect.dobYear || "").trim();
        if (d && m && y && y.length === 4) {
          const combined = formatDateDMYSlash(`${d}/${m}/${y}`);
          const enW = dateToWords(combined, "en");
          const guW = dateToWords(combined, "gu");
          extraRef.current = { ...extraRef.current, dateOfBirth: combined };
          printRef.current = { ...printRef.current, dobWordsEn: enW, dobWordsGu: guW };
          directFieldsRef.current = {
            ...nextDirect,
            dob: combined,
            dobWordsEn: enW,
            dobWordsGu: guW,
            dobWords: [enW, guW].filter(Boolean).join(" / "),
          };
        }
      }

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
    const baseExtra: ExtraFields = {
      ...DEFAULT_EXTRA,
      admissionDate: formatDateDMYSlash(student.startDate || ""),
      dateOfBirth: formatDateDMYSlash(student.dateOfBirth || ""),
    };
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
      leavingDate: formatDateDMYSlash(SAMPLE_LC.leavingDate || ""),
      admissionDate: formatDateDMYSlash(SAMPLE_LC.admissionDate || ""),
      dateOfBirth: formatDateDMYSlash(SAMPLE_LC.student.dateOfBirth || ""),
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
    await flushAutoSave(false);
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
      let loadedHistory: LcHistoryPayload = { lastEdit: null, lastPrint: null, recentLogs: [] };
      let grEntry: { admissionDate?: string; leavingDate?: string; progress?: string; conduct?: string; remarks?: string } | null = null;
      try {
        const draftRes = await fetch(`/api/certificates/lc-draft?studentId=${encodeURIComponent(s.id)}`);
        if (draftRes.ok) {
          const draftJson = await draftRes.json();
          draft = draftJson.draft || null;
          if (draftJson.history) loadedHistory = draftJson.history;
          grEntry = draftJson.grEntry || null;
        }
      } catch {
        draft = null;
      }

      const defaultAdmissionDate = formatDateDMYSlash(
        draft?.extra?.admissionDate || s.grAdmissionDate || grEntry?.admissionDate || s.startDate || "",
      );
      const defaultDob = formatDateDMYSlash(draft?.extra?.dateOfBirth || s.dateOfBirth || "");

      const nextExtra: ExtraFields = {
        ...DEFAULT_EXTRA,
        ...(draft?.extra || {}),
        admissionDate: defaultAdmissionDate,
        dateOfBirth: defaultDob,
        leavingDate: formatDateDMYSlash(draft?.extra?.leavingDate || grEntry?.leavingDate || ""),
      };
      const seededPrint = seedPrintFromStudent(
        { ...s, dateOfBirth: defaultDob || s.dateOfBirth },
        nextExtra,
      );
      const rawDraftPrint = draft?.print || {};
      const nextPrint: LCPrintText = {
        ...seededPrint,
        ...rawDraftPrint,
        birthPlaceEn: isImplicitSongadhTapiBirth(rawDraftPrint.birthPlaceEn)
          ? ""
          : rawDraftPrint.birthPlaceEn ?? seededPrint.birthPlaceEn,
        birthPlaceGu: isImplicitSongadhTapiBirth(rawDraftPrint.birthPlaceGu)
          ? ""
          : rawDraftPrint.birthPlaceGu ?? seededPrint.birthPlaceGu,
        nativeEn: isImplicitSongadhTapiPlace(rawDraftPrint.nativeEn)
          ? ""
          : rawDraftPrint.nativeEn ?? "",
        nativeGu: isImplicitSongadhTapiPlace(rawDraftPrint.nativeGu)
          ? ""
          : rawDraftPrint.nativeGu ?? "",
      };
      const nextDirect = { ...(draft?.fields || {}) };
      if (isImplicitSongadhTapiBirth(nextDirect.birthEn)) delete nextDirect.birthEn;
      if (isImplicitSongadhTapiBirth(nextDirect.birthGu)) delete nextDirect.birthGu;
      if (isImplicitSongadhTapiBirth(nextDirect.birthPlaceEn)) delete nextDirect.birthPlaceEn;
      if (isImplicitSongadhTapiBirth(nextDirect.birthPlaceGu)) delete nextDirect.birthPlaceGu;
      if (isImplicitSongadhTapiPlace(nextDirect.nativeEn)) delete nextDirect.nativeEn;
      if (isImplicitSongadhTapiPlace(nextDirect.nativeGu)) delete nextDirect.nativeGu;

      extraRef.current = nextExtra;
      printRef.current = nextPrint;
      directFieldsRef.current = nextDirect;
      pendingSaveRef.current = false;

      setExtra(nextExtra);
      setPrint(nextPrint);
      setDirectFields(nextDirect);
      setHistory(loadedHistory);
      setHasUnsavedChanges(false);
      setSaveState(draft ? "saved" : "idle");

      setLcData({
        student: { ...s, dateOfBirth: defaultDob || s.dateOfBirth },
        serialNo: data.lcSerialNo || "",
        issueDate: formatToday(),
        admissionDate: defaultAdmissionDate,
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

  useEffect(() => {
    const onVoiceUpdated = (ev: Event) => {
      const updatedId = (ev as CustomEvent<{ studentId?: string }>).detail?.studentId;
      if (updatedId && activeStudentIdRef.current === updatedId) {
        void load();
      }
    };
    window.addEventListener("shs:voice-data-updated", onVoiceUpdated);
    return () => window.removeEventListener("shs:voice-data-updated", onVoiceUpdated);
  }, [load]);

  const handlePrintClick = useCallback(() => {
    if (source === "preview") {
      window.print();
      return;
    }
    if (uiSyncTimerRef.current) {
      clearTimeout(uiSyncTimerRef.current);
      uiSyncTimerRef.current = null;
      flushUiFromRefs();
    }
    setPrintError("");
    setPrintConfirmOpen(true);
  }, [source, flushUiFromRefs]);

  const handleConfirmSaveAndPrint = useCallback(async () => {
    if (printSaving) return;
    setPrintSaving(true);
    setPrintError("");
    try {
      const savedOk = await persistDraft({ force: true });
      if (!savedOk) {
        setPrintError("Changes could not be saved to the database. Please check connection and retry.");
        setPrintSaving(false);
        return;
      }
      await recordPrintEvent(false);
      setPrintConfirmOpen(false);
      setTimeout(() => {
        window.print();
      }, 120);
    } finally {
      setPrintSaving(false);
    }
  }, [printSaving, persistDraft, recordPrintEvent]);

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
      onBeforePrint={() => recordPrintEvent(false)}
      onPrintClick={handlePrintClick}
      canPrint={!!displayData}
      printMargin={stablePackId === "24261004403" || stablePackId === "24261004404" ? "5mm" : "6mm"}
      packId={stablePackId}
    >
      <div className="no-print flex flex-wrap items-center justify-between gap-2 mb-3">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 border border-violet-200 px-3 py-1 text-xs text-violet-800 font-semibold">
          Format pack: <span className="font-mono">{stablePackId}</span>
          {stablePackId === "24261004403" || stablePackId === "24261004404"
            ? " · Upper Primary LC"
            : null}
        </span>

        {source === "live" && lcData ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 font-medium text-slate-700">
              <Edit3 className="h-3.5 w-3.5 text-blue-600" />
              Last Edit:{" "}
              <strong className="text-slate-900">
                {history.lastEdit ? formatHistoryDateTime(history.lastEdit.createdAt) : "Not edited yet"}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 font-medium text-slate-700">
              <Printer className="h-3.5 w-3.5 text-emerald-600" />
              Last Print:{" "}
              <strong className="text-slate-900">
                {history.lastPrint ? formatHistoryDateTime(history.lastPrint.createdAt) : "Not printed yet"}
              </strong>
            </span>
          </div>
        ) : null}
      </div>

      <CertificateFilters
        value={filters}
        onChange={setFilters}
        onLoad={load}
        showStudent={!lockedStudentId}
        students={students}
        lockedStudentId={lockedStudentId || undefined}
        lockedStudentLabel={lockedLabel}
      />

      {displayData ? (
        <div className="no-print mb-6 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          {/* Top Student Summary + Save Controls + Section Tabs */}
          <div className="border-b border-slate-100 bg-gradient-to-r from-blue-50/70 via-white to-amber-50/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <User className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-slate-900 truncate font-gujarati">
                    {print.nameGu || print.nameEn || studentListName(displayData.student as Parameters<typeof studentListName>[0])}
                  </p>
                  {displayData.student.grNumber ? (
                    <span className="rounded-md bg-blue-100 px-2 py-0.5 font-mono text-xs font-bold text-blue-900">
                      GR {displayData.student.grNumber}
                    </span>
                  ) : null}
                  {displayData.student.standard ? (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                      Std {displayData.student.standard}
                      {displayData.student.section ? `-${displayData.student.section}` : ""}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  All edits auto-save permanently to LC, Student Profile &amp; General Register
                </p>
              </div>
            </div>

            {source === "live" ? (
              <div className="flex flex-wrap items-center gap-2">
                {saveState === "saving" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-1 text-xs font-semibold text-amber-900">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Saving…
                  </span>
                ) : saveState === "saved" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                    <Check className="h-3 w-3" />
                    Saved permanently
                  </span>
                ) : saveState === "error" ? (
                  <button
                    type="button"
                    onClick={() => void persistDraft()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-red-100 border border-red-300 px-2.5 py-1 text-xs font-semibold text-red-800 hover:bg-red-200"
                  >
                    <AlertCircle className="h-3 w-3" />
                    Save failed · Retry
                  </button>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2.5 py-1 text-xs text-slate-700">
                    Auto-save active
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => void persistDraft()}
                  className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Now
                </button>
                <button
                  type="button"
                  onClick={() => void handleResetSaved()}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                  title="Reset saved LC edits back to student profile"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
            ) : null}
          </div>

          {/* Tabs */}
          <div className="flex flex-wrap gap-1 border-b border-slate-100 bg-slate-50/70 px-4 py-2">
            <button
              type="button"
              onClick={() => setEditorTab("main")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                editorTab === "main"
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-white hover:text-slate-900"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              Dates, Native Place &amp; Leaving Details
            </button>
            <button
              type="button"
              onClick={() => setEditorTab("bilingual")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                editorTab === "bilingual"
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-white hover:text-slate-900"
              }`}
            >
              <Languages className="h-3.5 w-3.5" />
              Bilingual Student Details (Gujarati Typing + Suggestions)
            </button>
            <button
              type="button"
              onClick={() => setEditorTab("history")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                editorTab === "history"
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-white hover:text-slate-900"
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Last Edit &amp; Print History ({history.recentLogs.length})
            </button>
          </div>

          <div className="p-4">
            {editorTab === "main" ? (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <DateField
                    label="Date of Admission (DD/MM/YYYY)"
                    value={extra.admissionDate}
                    onChange={(v) => updateExtra({ admissionDate: v })}
                    outputFormat="dmy-slash"
                    placeholder="08/06/2026"
                  />
                  <DateField
                    label="Date of Birth (DD/MM/YYYY)"
                    value={extra.dateOfBirth}
                    onChange={(v) => updateExtra({ dateOfBirth: v })}
                    outputFormat="dmy-slash"
                  />
                  <DateField
                    label={t("certificates.leavingDate")}
                    value={extra.leavingDate}
                    onChange={(v) => updateExtra({ leavingDate: v })}
                    outputFormat="dmy-slash"
                  />
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">
                      School Outward No.
                    </label>
                    <Input
                      value={extra.outwardNo}
                      onChange={(e) => updateExtra({ outwardNo: e.target.value })}
                      placeholder="જાવક નંબર"
                    />
                  </div>
                </div>

                {/* DOB Words Live Preview & Override */}
                <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-3 grid gap-3 sm:grid-cols-2">
                  <Input
                    label="DOB in Words (English)"
                    value={print.dobWordsEn || ""}
                    onChange={(e) => setPrintField("dobWordsEn", e.target.value)}
                    placeholder="Fourth June Two Thousand Fourteen"
                  />
                  <GujaratiImeInput
                    key={`dobWordsGu-${activeStudentId}`}
                    label="ખ્રિસ્તી વર્ષ અનુસાર જન્મ તારીખ શબ્દોમાં (Gujarati)"
                    value={print.dobWordsGu || ""}
                    onChange={(v) => setPrintField("dobWordsGu", v)}
                    placeholder="ચોથી જૂન બે હજાર ચૌદ"
                    hint="Type in English for Gujarati word suggestions"
                  />
                </div>

                {/* Birth Place & Native Place */}
                <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 mb-2">
                      <MapPin className="h-3.5 w-3.5" />
                      4. Place of Birth (With Taluka/District) — shows &quot;-&quot; when default, saves permanently
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Input
                        label={t("certificates.birthPlaceEn")}
                        value={print.birthPlaceEn || ""}
                        onChange={(e) => setPrintField("birthPlaceEn", e.target.value)}
                        placeholder="- or e.g. Vyara, Ta. Vyara, Dist. Tapi"
                      />
                      <GujaratiImeInput
                        key={`birthGuMain-${activeStudentId}`}
                        label={t("certificates.birthPlaceGu")}
                        value={print.birthPlaceGu || ""}
                        latinSource={print.birthPlaceEn || ""}
                        onChange={(v) => setPrintField("birthPlaceGu", v)}
                        placeholder="- અથવા દા.ત. વ્યારા, તા. વ્યારા, જિ. તાપી"
                        hint="Type in English (e.g. vyara, ta, dist) for Gujarati suggestions"
                      />
                    </div>
                  </div>
                  <div className="border-t border-amber-200/70 pt-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 mb-2">
                      <MapPin className="h-3.5 w-3.5" />
                      5. Native Place / વતન (Blank by default — only admin-entered values show on LC)
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Input
                        label="Native Place (English)"
                        value={print.nativeEn || ""}
                        onChange={(e) => setPrintField("nativeEn", e.target.value)}
                        placeholder="Leave blank or type e.g. Vyara, Dist. Tapi"
                      />
                      <GujaratiImeInput
                        key={`nativeGu-${activeStudentId}`}
                        label="વતન (Gujarati — type phonetically for suggestions)"
                        value={print.nativeGu || ""}
                        latinSource={print.nativeEn || ""}
                        onChange={(v) => setPrintField("nativeGu", v)}
                        placeholder="દા.ત. વ્યારા, જિ. તાપી"
                        hint="Type in English (e.g. vyara tapi) to pick Gujarati suggestions"
                      />
                    </div>
                  </div>
                </div>

                {/* Reason / Progress / Conduct / Remarks / SSC */}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <Input
                      label={t("certificates.reason")}
                      value={extra.reason}
                      onChange={(e) => updateExtra({ reason: e.target.value })}
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {REASON_PRESETS.map((p) => (
                        <button
                          key={p.en}
                          type="button"
                          onClick={() => {
                            updateExtra({ reason: p.en });
                            setPrintField("reasonGu", p.gu);
                          }}
                          className="rounded-md bg-slate-100 hover:bg-blue-50 border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 cursor-pointer"
                        >
                          {p.gu}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <Input
                      label={t("certificates.progress")}
                      value={extra.progress}
                      onChange={(e) => updateExtra({ progress: e.target.value })}
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {QUALITY_PRESETS.map((p) => (
                        <button
                          key={p.en}
                          type="button"
                          onClick={() => {
                            updateExtra({ progress: p.en });
                            setPrintField("progressGu", p.gu);
                          }}
                          className="rounded-md bg-slate-100 hover:bg-blue-50 border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 cursor-pointer"
                        >
                          {p.gu}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <Input
                      label={t("certificates.conduct")}
                      value={extra.conduct}
                      onChange={(e) => updateExtra({ conduct: e.target.value })}
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {QUALITY_PRESETS.map((p) => (
                        <button
                          key={p.en}
                          type="button"
                          onClick={() => {
                            updateExtra({ conduct: p.en });
                            setPrintField("conductGu", p.gu);
                          }}
                          className="rounded-md bg-slate-100 hover:bg-blue-50 border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 cursor-pointer"
                        >
                          {p.gu}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <Input
                      label="Remarks (English)"
                      value={extra.remarks}
                      onChange={(e) => updateExtra({ remarks: e.target.value })}
                    />
                  </div>
                  <div>
                    <Input
                      label={t("certificates.sscExam")}
                      value={extra.sscExam}
                      onChange={(e) => updateExtra({ sscExam: e.target.value })}
                      placeholder="2026"
                    />
                  </div>
                  <div>
                    <Input
                      label={t("certificates.sscSeatNo")}
                      value={extra.sscSeatNo}
                      onChange={(e) => updateExtra({ sscSeatNo: e.target.value })}
                      placeholder="Seat No."
                    />
                  </div>
                </div>
              </div>
            ) : editorTab === "bilingual" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label={t("certificates.nameEn")}
                  value={print.nameEn || ""}
                  onChange={(e) => setPrintField("nameEn", e.target.value)}
                />
                <GujaratiImeInput
                  key={`nameGu-${activeStudentId}`}
                  label={`${t("certificates.nameGu")} (with suggestions)`}
                  value={print.nameGu || ""}
                  onChange={(v) => setPrintField("nameGu", v)}
                  hint="Type English phonetically for Gujarati name suggestions"
                />
                <Input
                  label={t("certificates.religionCasteEn")}
                  value={print.religionCasteEn || ""}
                  onChange={(e) => setPrintField("religionCasteEn", e.target.value)}
                />
                <GujaratiImeInput
                  key={`casteGu-${activeStudentId}`}
                  label={t("certificates.religionCasteGu")}
                  value={print.religionCasteGu || ""}
                  onChange={(v) => setPrintField("religionCasteGu", v)}
                />
                <Input
                  label={t("certificates.motherEn")}
                  value={print.motherEn || ""}
                  onChange={(e) => setPrintField("motherEn", e.target.value)}
                />
                <GujaratiImeInput
                  key={`motherGu-${activeStudentId}`}
                  label={t("certificates.motherGu")}
                  value={print.motherGu || ""}
                  onChange={(v) => setPrintField("motherGu", v)}
                />
                <Input
                  label={t("certificates.birthPlaceEn")}
                  value={print.birthPlaceEn || ""}
                  onChange={(e) => setPrintField("birthPlaceEn", e.target.value)}
                />
                <GujaratiImeInput
                  key={`birthGu-${activeStudentId}`}
                  label={t("certificates.birthPlaceGu")}
                  value={print.birthPlaceGu || ""}
                  onChange={(v) => setPrintField("birthPlaceGu", v)}
                />
                <Input
                  label="Last School Attended (English)"
                  value={print.lastSchoolEn || ""}
                  onChange={(e) => setPrintField("lastSchoolEn", e.target.value)}
                />
                <GujaratiImeInput
                  key={`lastSchoolGu-${activeStudentId}`}
                  label="છેલ્લી શાળા (Gujarati)"
                  value={print.lastSchoolGu || ""}
                  onChange={(v) => setPrintField("lastSchoolGu", v)}
                />
                <GujaratiImeInput
                  key={`reasonGu-${activeStudentId}`}
                  label={t("certificates.reasonGu")}
                  value={print.reasonGu || ""}
                  onChange={(v) => setPrintField("reasonGu", v)}
                />
                <GujaratiImeInput
                  key={`progressGu-${activeStudentId}`}
                  label={t("certificates.progressGu")}
                  value={print.progressGu || ""}
                  onChange={(v) => setPrintField("progressGu", v)}
                />
                <GujaratiImeInput
                  key={`conductGu-${activeStudentId}`}
                  label={t("certificates.conductGu")}
                  value={print.conductGu || ""}
                  onChange={(v) => setPrintField("conductGu", v)}
                />
                <GujaratiImeInput
                  key={`remarksGu-${activeStudentId}`}
                  label="વિશેષ નોંધ (ગુજરાતી)"
                  value={print.remarksGu || ""}
                  onChange={(v) => setPrintField("remarksGu", v)}
                />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-900">
                        <Edit3 className="h-3.5 w-3.5" />
                        Last Edit Record
                      </span>
                      {history.lastEdit ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700">
                          <Clock className="h-3 w-3" />
                          {formatHistoryDateTime(history.lastEdit.createdAt)}
                        </span>
                      ) : null}
                    </div>
                    {history.lastEdit ? (
                      <div className="space-y-1.5">
                        <p className="text-xs text-slate-700">
                          By <strong className="text-slate-900">{history.lastEdit.actorName}</strong>{" "}
                          <span className="text-slate-500">({history.lastEdit.actorRole})</span>
                        </p>
                        <p className="text-xs font-medium text-slate-800">{history.lastEdit.summary}</p>
                        {history.lastEdit.lines.length > 0 ? (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {history.lastEdit.lines.slice(0, 6).map((line, i) => (
                              <span
                                key={`${line.field}-${i}`}
                                className="rounded-md bg-white border border-blue-200 px-2 py-0.5 text-[11px] text-slate-700"
                              >
                                <strong>{line.field}:</strong> {line.from} → {line.to}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">No edit history recorded yet for this student.</p>
                    )}
                  </div>

                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                        <Printer className="h-3.5 w-3.5" />
                        Last Print Record
                      </span>
                      {history.lastPrint ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                          <Clock className="h-3 w-3" />
                          {formatHistoryDateTime(history.lastPrint.createdAt)}
                        </span>
                      ) : null}
                    </div>
                    {history.lastPrint ? (
                      <div className="space-y-1.5">
                        <p className="text-xs text-slate-700">
                          Printed by <strong className="text-slate-900">{history.lastPrint.actorName}</strong>{" "}
                          <span className="text-slate-500">({history.lastPrint.actorRole})</span>
                        </p>
                        <p className="text-xs font-medium text-slate-800">{history.lastPrint.summary}</p>
                        {history.lastPrint.lines.length > 0 ? (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {history.lastPrint.lines.slice(0, 6).map((line, i) => (
                              <span
                                key={`${line.field}-${i}`}
                                className="rounded-md bg-white border border-emerald-200 px-2 py-0.5 text-[11px] text-slate-700"
                              >
                                <strong>{line.field}:</strong> {line.to}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">No LC print recorded yet for this student.</p>
                    )}
                  </div>
                </div>

                {history.recentLogs.length > 0 ? (
                  <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <div className="bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 border-b border-slate-200">
                      Recent Activity Timeline ({history.recentLogs.length})
                    </div>
                    <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                      {history.recentLogs.map((entry) => (
                        <div key={entry.id} className="px-3 py-2.5 flex flex-wrap items-start justify-between gap-2 text-xs">
                          <div className="space-y-0.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                  entry.action === "lc_print"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-blue-100 text-blue-800"
                                }`}
                              >
                                {entry.action === "lc_print" ? "Print" : "Edit"}
                              </span>
                              <span className="font-semibold text-slate-900">{entry.actorName}</span>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-600">{entry.summary}</span>
                            </div>
                          </div>
                          <span className="text-[11px] text-slate-500 shrink-0">
                            {formatHistoryDateTime(entry.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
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
                  issueDate: formatToday(),
                  admissionDate: extra.admissionDate || displayData.admissionDate || "",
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
                  void flushAutoSave(false);
                }
              : undefined
          }
          onResetAll={source === "live" ? () => void handleResetSaved() : undefined}
        />
      ) : (
        <p className="no-print text-slate-500 text-center py-12">{t("certificates.previewOrLoad")}</p>
      )}
      {printConfirmOpen && displayData ? (
        <div className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-white">
                  <Printer className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Confirm LC Print</h3>
                  <p className="text-[11px] text-slate-500">Save changes permanently to DB before printing</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPrintConfirmOpen(false)}
                disabled={printSaving}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                <p className="font-bold text-sm text-slate-900 font-gujarati">
                  {print.nameGu || print.nameEn || displayData.student.firstName}
                </p>
                <div className="grid grid-cols-2 gap-1.5 text-slate-600">
                  <span>
                    GR: <strong className="text-slate-900">{displayData.student.grNumber || "—"}</strong>
                  </span>
                  <span>
                    LC No: <strong className="text-slate-900">{displayData.serialNo || "—"}</strong>
                  </span>
                  <span>
                    Admission: <strong className="text-slate-900">{extra.admissionDate || "—"}</strong>
                  </span>
                  <span>
                    Leaving: <strong className="text-slate-900">{extra.leavingDate || displayData.leavingDate || "—"}</strong>
                  </span>
                  <span className="col-span-2 font-gujarati">
                    Birth Place: <strong className="text-slate-900">{print.birthPlaceGu || print.birthPlaceEn || "-"}</strong>
                  </span>
                  <span className="col-span-2 font-gujarati">
                    Native Place: <strong className="text-slate-900">{print.nativeGu || print.nativeEn || "—"}</strong>
                  </span>
                </div>
              </div>

              {hasUnsavedChanges || saveState === "saving" || saveState === "error" ? (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-900">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    You have modified LC details. Clicking{" "}
                    <strong>Save to DB &amp; Print</strong> will save all changes permanently to the database before printing.
                  </span>
                </div>
              ) : (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-emerald-900">
                  <Check className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
                  <span>
                    All changes are saved in database. Confirm to record this print in history and print the LC.
                  </span>
                </div>
              )}

              {printError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-800 font-medium">
                  {printError}
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setPrintConfirmOpen(false)}
                disabled={printSaving}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmSaveAndPrint()}
                disabled={printSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                {printSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Printer className="h-3.5 w-3.5" />
                )}
                {hasUnsavedChanges || saveState !== "saved" ? "Save to DB & Print" : "Confirm & Print"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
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
