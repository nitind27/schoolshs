"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Mic,
  MicOff,
  Radio,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  FileText,
  GraduationCap,
  UserCheck,
  Loader2,
  HelpCircle,
} from "lucide-react";
import { useLocale } from "@/i18n/locale-provider";
import { AUTH_CHANGED_EVENT } from "@/lib/auth-client";
import { parseWakeWord } from "@/lib/voice/assistant-parser";

type VoiceStudentSummary = {
  id: string;
  nameEn: string;
  nameGu: string;
  grNumber: string;
  rollNumber: string;
  standard: string;
  division: string;
  mobileNumber: string;
  birthPlace: string;
  motherName: string;
  status: string;
};

type VoiceActionLink = {
  id: string;
  label: string;
  labelGu: string;
  href: string;
  category: "certificate" | "academic" | "student";
};

type VoiceExamSummary = {
  id: string;
  name: string;
  academicYear: string;
  standard: string;
  subjects: { id: string; name: string; maxMarks: number }[];
};

type VoiceCommandResponse = {
  ok?: boolean;
  intent?: string;
  planSummaryGu?: string;
  planSummaryEn?: string;
  stepsCount?: number;
  speechGu?: string;
  speechEn?: string;
  navigateTo?: string;
  clientAction?: "print" | "back" | "stop" | "help" | "locale_gu" | "locale_en";
  pageActions?: Array<"load_data" | "preview" | "save">;
  student?: VoiceStudentSummary;
  candidates?: VoiceStudentSummary[];
  actions?: VoiceActionLink[];
  exams?: VoiceExamSummary[];
  refreshEvent?: boolean;
  error?: string;
};

type VoiceLang = "gu-IN" | "hi-IN" | "en-IN";
type ListenMode = "idle" | "wake" | "active" | "processing" | "speaking";

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: BrowserSpeechRecognitionResult;
  };
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecCtor = new () => BrowserSpeechRecognition;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecCtor;
    webkitSpeechRecognition?: SpeechRecCtor;
    __shsVoiceExecute?: (text: string) => Promise<void>;
  }
}

const HANDSFREE_KEY = "shs_voice_handsfree";
const LANG_KEY = "shs_voice_lang";
const STUDENT_KEY = "shs_voice_active_student";
const ACTIONS_KEY = "shs_voice_active_actions";
const STAFF_ROLES = new Set(["school_admin", "teacher", "clerk", "supervisor", "ca", "super_admin"]);

function isHiddenVoiceRoute(pathname: string): boolean {
  if (!pathname) return true;
  if (
    pathname === "/login" ||
    pathname === "/offline" ||
    pathname === "/student-result" ||
    pathname.startsWith("/student-result/") ||
    pathname.startsWith("/verify/result/") ||
    pathname.startsWith("/m/") ||
    pathname.startsWith("/letterhead/view") ||
    pathname.startsWith("/student-edit") ||
    pathname === "/results/print" ||
    pathname === "/student/results/print"
  ) {
    return true;
  }
  return false;
}

function playWakeChime() {
  if (typeof window === "undefined") return;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc1.type = "sine";
    osc2.type = "sine";
    osc1.frequency.setValueAtTime(587.33, now); // D5
    osc2.frequency.setValueAtTime(880, now + 0.09); // A5
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.11);
    osc2.start(now + 0.09);
    osc2.stop(now + 0.35);
    setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 450);
  } catch {
    /* ignore audio errors */
  }
}

function runDomPageAction(action: "load_data" | "preview" | "save" | "print"): boolean {
  if (typeof document === "undefined") return false;
  const matcherByAction: Record<typeof action, RegExp[]> = {
    load_data: [/ડેટા\s*લોડ/i, /\bload\s*(?:data|student)?\b/i],
    preview: [/ટેમ્પલેટ\s*જુઓ/i, /\bpreview\b/i],
    save: [/સેવ\s*(?:અને|કરો)?/i, /\bsave(?:\s*&\s*print|\s*changes|\s*draft)?\b/i],
    print: [/છાપો/i, /\bprint\b/i],
  };
  const buttons = Array.from(document.querySelectorAll("main button, [role='dialog'] button"));
  for (const pat of matcherByAction[action]) {
    const match = buttons.find((btn) => {
      const el = btn as HTMLButtonElement;
      if (el.disabled || el.closest("[data-testid='voice-assistant-panel']")) return false;
      return pat.test(el.innerText || el.getAttribute("aria-label") || "");
    }) as HTMLButtonElement | undefined;
    if (match) {
      match.click();
      return true;
    }
  }
  if (action === "print") {
    window.print();
    return true;
  }
  return false;
}

export function VoiceAssistant() {
  const pathname = usePathname() || "";
  const router = useRouter();
  const { locale, setLocale } = useLocale();

  const [roleAllowed, setRoleAllowed] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [mode, setMode] = useState<ListenMode>("idle");
  const [handsFree, setHandsFree] = useState(false);
  const [mutedSpeech, setMutedSpeech] = useState(false);
  const [voiceLang, setVoiceLang] = useState<VoiceLang>("gu-IN");
  const [interimText, setInterimText] = useState("");
  const [manualInput, setManualInput] = useState("");
  const [lastHeard, setLastHeard] = useState("");
  const [planSummary, setPlanSummary] = useState("");
  const [replyText, setReplyText] = useState("");
  const [errorText, setErrorText] = useState("");
  const [activeStudent, setActiveStudent] = useState<VoiceStudentSummary | null>(null);
  const [candidates, setCandidates] = useState<VoiceStudentSummary[]>([]);
  const [actions, setActions] = useState<VoiceActionLink[]>([]);
  const [exams, setExams] = useState<VoiceExamSummary[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>("");
  const [speechSupported, setSpeechSupported] = useState(true);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const keepLoopRef = useRef(false);
  const panelOpenRef = useRef(false);
  const handsFreeRef = useRef(false);
  const voiceLangRef = useRef<VoiceLang>("gu-IN");
  const mutedRef = useRef(false);
  const activeStudentRef = useRef<VoiceStudentSummary | null>(null);
  const selectedExamIdRef = useRef("");
  const localeRef = useRef(locale);
  const speakingRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const wakeDebounceTimerRef = useRef<number | null>(null);
  const recSessionIdRef = useRef(0);
  const noSpeechRetriesRef = useRef(0);
  const permissionDeniedRef = useRef(false);
  const fatalRecErrorRef = useRef(false);

  useEffect(() => {
    panelOpenRef.current = panelOpen;
  }, [panelOpen]);
  useEffect(() => {
    handsFreeRef.current = handsFree;
  }, [handsFree]);
  useEffect(() => {
    voiceLangRef.current = voiceLang;
  }, [voiceLang]);
  useEffect(() => {
    mutedRef.current = mutedSpeech;
  }, [mutedSpeech]);
  useEffect(() => {
    activeStudentRef.current = activeStudent;
  }, [activeStudent]);
  useEffect(() => {
    selectedExamIdRef.current = selectedExamId;
  }, [selectedExamId]);
  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  const hidden = isHiddenVoiceRoute(pathname);

  // Check staff auth & hydrate saved settings cleanly
  useEffect(() => {
    if (hidden) return;
    let active = true;
    const savedHandsFree = localStorage.getItem(HANDSFREE_KEY) !== "0";
    const savedLang = localStorage.getItem(LANG_KEY) as VoiceLang | null;
    const savedStudent = sessionStorage.getItem(STUDENT_KEY);
    const savedActions = sessionStorage.getItem(ACTIONS_KEY);

    if (savedLang === "gu-IN" || savedLang === "hi-IN" || savedLang === "en-IN") {
      queueMicrotask(() => {
        if (active) setVoiceLang(savedLang);
      });
    } else if (locale === "en") {
      queueMicrotask(() => {
        if (active) setVoiceLang("en-IN");
      });
    }

    if (savedStudent) {
      try {
        const parsed = JSON.parse(savedStudent) as VoiceStudentSummary;
        if (parsed?.id) queueMicrotask(() => active && setActiveStudent(parsed));
      } catch {
        /* ignore */
      }
    }
    if (savedActions) {
      try {
        const parsed = JSON.parse(savedActions) as VoiceActionLink[];
        if (Array.isArray(parsed)) queueMicrotask(() => active && setActions(parsed));
      } catch {
        /* ignore */
      }
    }

    const supported = Boolean(
      typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition),
    );
    queueMicrotask(() => {
      if (active) setSpeechSupported(supported);
    });

    const loadAuth = () => {
      fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { user?: { role?: string } } | null) => {
          if (!active) return;
          const ok = Boolean(data?.user?.role && STAFF_ROLES.has(data.user.role));
          setRoleAllowed(ok);
          if (ok && savedHandsFree) {
            setHandsFree(true);
          }
        })
        .catch(() => {
          if (active) setRoleAllowed(false);
        });
    };

    loadAuth();
    window.addEventListener(AUTH_CHANGED_EVENT, loadAuth);

    return () => {
      active = false;
      window.removeEventListener(AUTH_CHANGED_EVENT, loadAuth);
    };
  }, [hidden, locale]);

  // Notify TopNavbar of current active / hands-free state
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("shs:voice-handsfree-state", {
        detail: {
          handsFree,
          listening: mode === "active" || mode === "processing" || mode === "speaking",
          panelOpen,
        },
      }),
    );
  }, [handsFree, mode, panelOpen]);

  const stopRecognition = useCallback(() => {
    if (restartTimerRef.current) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (wakeDebounceTimerRef.current) {
      window.clearTimeout(wakeDebounceTimerRef.current);
      wakeDebounceTimerRef.current = null;
    }
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        /* ignore */
      }
    }
  }, []);

  const startRecognitionRef = useRef<(listenKind: "active" | "wake") => void>(() => {});

  const speakResponse = useCallback(
    (speechGu: string, speechEn: string, shouldRelistenAfter: boolean) => {
      const useEn = localeRef.current === "en" && voiceLangRef.current === "en-IN";
      const textToSay = useEn ? speechEn : speechGu;
      setReplyText(localeRef.current === "en" ? speechEn : speechGu);

      if (mutedRef.current || typeof window === "undefined" || !("speechSynthesis" in window)) {
        if (shouldRelistenAfter && keepLoopRef.current) {
          setMode("active");
          startRecognitionRef.current("active");
        } else if (handsFreeRef.current) {
          setMode("wake");
          startRecognitionRef.current("wake");
        } else {
          setMode("idle");
        }
        return;
      }

      try {
        window.speechSynthesis.cancel();
        stopRecognition();
        speakingRef.current = true;
        setMode("speaking");

        const utter = new SpeechSynthesisUtterance(textToSay);
        utter.lang = useEn ? "en-IN" : "gu-IN";
        utter.rate = 1.02;

        // Fallback gracefully if no gu-IN voice is installed on Windows/Android
        const voices = window.speechSynthesis.getVoices();
        const langPrefix = useEn ? "en" : "gu";
        const matched =
          voices.find((v) => v.lang.toLowerCase().startsWith(utter.lang.toLowerCase())) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
          voices.find((v) => v.lang.toLowerCase().startsWith("hi"));
        if (matched) utter.voice = matched;

        let finalized = false;
        const doneSpeaking = () => {
          if (finalized) return;
          finalized = true;
          speakingRef.current = false;
          if (shouldRelistenAfter && keepLoopRef.current && panelOpenRef.current) {
            setMode("active");
            startRecognitionRef.current("active");
          } else if (handsFreeRef.current) {
            setMode("wake");
            startRecognitionRef.current("wake");
          } else {
            setMode("idle");
          }
        };

        utter.onend = doneSpeaking;
        utter.onerror = doneSpeaking;
        // Safety fallback in case browser speechSynthesis stalls
        window.setTimeout(doneSpeaking, Math.min(Math.max(textToSay.length * 85, 2500), 9000));
        window.speechSynthesis.speak(utter);
      } catch {
        speakingRef.current = false;
        if (shouldRelistenAfter && keepLoopRef.current) {
          startRecognitionRef.current("active");
        } else {
          setMode(handsFreeRef.current ? "wake" : "idle");
        }
      }
    },
    [stopRecognition],
  );

  const executeVoiceText = useCallback(
    async (rawTranscript: string) => {
      const cleaned = rawTranscript.trim();
      if (!cleaned) return;
      stopRecognition();
      setErrorText("");
      setLastHeard(cleaned);
      setPlanSummary("");
      setInterimText("");
      setMode("processing");
      setPanelOpen(true);

      try {
        const res = await fetch("/api/voice/command", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            text: cleaned,
            activeStudentId: activeStudentRef.current?.id ?? null,
            examId: selectedExamIdRef.current || null,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as VoiceCommandResponse;
        if (!res.ok) {
          const msg = data.error || `Voice command error (HTTP ${res.status}).`;
          setErrorText(msg);
          keepLoopRef.current = false;
          speakResponse(msg, msg, false);
          return;
        }

        const compiledPlan =
          localeRef.current === "en" ? data.planSummaryEn : data.planSummaryGu;
        if (compiledPlan) {
          setPlanSummary(compiledPlan);
        }

        if (data.student) {
          setActiveStudent(data.student);
          setCandidates([]);
          sessionStorage.setItem(STUDENT_KEY, JSON.stringify(data.student));
        } else if (data.candidates?.length) {
          setCandidates(data.candidates);
        }

        if (data.actions) {
          setActions(data.actions);
          sessionStorage.setItem(ACTIONS_KEY, JSON.stringify(data.actions));
        }
        if (data.exams) {
          setExams(data.exams);
          if (data.exams.length && !selectedExamIdRef.current) {
            setSelectedExamId(data.exams[0].id);
          }
        }

        if (data.refreshEvent) {
          window.dispatchEvent(
            new CustomEvent("shs:voice-data-updated", {
              detail: { studentId: data.student?.id, intent: data.intent },
            }),
          );
          router.refresh();
        }

        if (data.clientAction === "stop") {
          keepLoopRef.current = false;
          speakResponse(data.speechGu || "બંધ કરું છું.", data.speechEn || "Stopped.", false);
          return;
        }
        if (data.clientAction === "locale_gu") setLocale("gu");
        if (data.clientAction === "locale_en") setLocale("en");
        if (data.clientAction === "back") {
          router.back();
        }
        if (data.navigateTo) {
          router.push(data.navigateTo);
        }

        const domDelay = data.navigateTo ? 750 : 250;
        if (data.pageActions?.length) {
          window.setTimeout(() => {
            for (const act of data.pageActions || []) {
              runDomPageAction(act);
            }
          }, domDelay);
        }
        if (data.clientAction === "print") {
          window.setTimeout(() => {
            runDomPageAction("print");
          }, data.navigateTo ? 850 : 350);
        }

        const shouldContinue = !data.navigateTo && data.clientAction !== "print";
        keepLoopRef.current = shouldContinue;
        speakResponse(
          data.speechGu || "થઈ ગયું.",
          data.speechEn || "Done.",
          shouldContinue,
        );
      } catch {
        setErrorText("Network error processing voice command.");
        keepLoopRef.current = false;
        setMode(handsFreeRef.current ? "wake" : "idle");
      }
    },
    [router, setLocale, speakResponse, stopRecognition],
  );

  // Expose helper for programmatic tests & cross-component calls
  useEffect(() => {
    window.__shsVoiceExecute = executeVoiceText;
    return () => {
      delete window.__shsVoiceExecute;
    };
  }, [executeVoiceText]);

  const startRecognition = useCallback(
    (listenKind: "active" | "wake") => {
      if (typeof window === "undefined" || speakingRef.current) return;
      if (
        !window.isSecureContext &&
        window.location.hostname !== "localhost" &&
        window.location.hostname !== "127.0.0.1"
      ) {
        setErrorText(
          "માઇક્રોફોન ફક્ત HTTPS અથવા localhost પર ચાલે છે. અહીં નીચે લખીને આદેશ ચલાવી શકો છો. (Mic requires HTTPS/localhost)",
        );
        setMode("idle");
        return;
      }
      const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Ctor) {
        setSpeechSupported(false);
        setErrorText(
          "આ બ્રાઉઝરમાં SpeechRecognition ઉપલબ્ધ નથી. કૃપા કરીને Chrome/Edge વાપરો અથવા નીચે લખો.",
        );
        setMode("idle");
        return;
      }

      const hadPrev = Boolean(recognitionRef.current);
      stopRecognition();
      const sessionId = ++recSessionIdRef.current;

      const boot = () => {
        if (recSessionIdRef.current !== sessionId || speakingRef.current) return;
        const rec = new Ctor();
        rec.lang = voiceLangRef.current;
        rec.continuous = listenKind === "wake";
        rec.interimResults = true;

        rec.onresult = (event) => {
          if (recSessionIdRef.current !== sessionId) return;
          noSpeechRetriesRef.current = 0;
          let finalSeg = "";
          let interimSeg = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const item = event.results[i];
            const text = item?.[0]?.transcript || "";
            if (item.isFinal) finalSeg += ` ${text}`;
            else interimSeg += ` ${text}`;
          }

          const live = (finalSeg || interimSeg).trim();
          if (!live) return;

          if (listenKind === "wake") {
            const { woke, trailingCommand } = parseWakeWord(live);
            if (woke) {
              if (wakeDebounceTimerRef.current) {
                window.clearTimeout(wakeDebounceTimerRef.current);
                wakeDebounceTimerRef.current = null;
              }
              if (finalSeg.trim()) {
                playWakeChime();
                setPanelOpen(true);
                keepLoopRef.current = true;
                if (trailingCommand) {
                  void executeVoiceText(trailingCommand);
                } else {
                  speakResponse(
                    "હા જી, બોલો — GR નંબર કે કોઈ કામ કહો.",
                    "Yes, I am listening. Speak a GR number or command.",
                    true,
                  );
                }
              } else {
                // Interim wake heard — wait briefly in case the user is finishing a multi-word command
                wakeDebounceTimerRef.current = window.setTimeout(() => {
                  if (recSessionIdRef.current !== sessionId) return;
                  playWakeChime();
                  setPanelOpen(true);
                  keepLoopRef.current = true;
                  if (trailingCommand) {
                    void executeVoiceText(trailingCommand);
                  } else {
                    speakResponse(
                      "હા જી, બોલો — GR નંબર કે કોઈ કામ કહો.",
                      "Yes, I am listening. Speak a GR number or command.",
                      true,
                    );
                  }
                }, 650);
              }
            }
            return;
          }

          setInterimText(interimSeg.trim());
          if (finalSeg.trim()) {
            const { woke, trailingCommand } = parseWakeWord(finalSeg.trim());
            const cmd = woke ? trailingCommand : finalSeg.trim();
            if (cmd) {
              void executeVoiceText(cmd);
            } else {
              playWakeChime();
              speakResponse("હા જી, બોલો.", "Yes, go ahead.", true);
            }
          }
        };

        rec.onerror = (ev) => {
          if (recSessionIdRef.current !== sessionId) return;
          if (ev.error === "aborted") return;

          if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
            permissionDeniedRef.current = true;
            setErrorText(
              "માઇક પરમિશન જરૂરી છે — ઉપર બારમાં Mic બટન દબાવો અથવા બ્રાઉઝરમાંથી Mic Allow કરો.",
            );
            keepLoopRef.current = false;
            setMode("idle");
            return;
          }
          if (ev.error === "audio-capture") {
            fatalRecErrorRef.current = true;
            setErrorText(
              "માઇક્રોફોન ડિવાઇસ મળ્યો નથી — Mic કનેક્ટ કરો અથવા નીચે લખીને ચલાવો. (No microphone found)",
            );
            keepLoopRef.current = false;
            setMode("idle");
            return;
          }
          if (ev.error === "network") {
            fatalRecErrorRef.current = true;
            setErrorText(
              "બ્રાઉઝર વોઇસ-ટુ-ટેક્સ્ટ નેટવર્ક એરર (Speech API offline/blocked). ઇન્ટરનેટ ચકાસો અથવા નીચે ટાઇપ કરો.",
            );
            keepLoopRef.current = false;
            setMode("idle");
            return;
          }
          if (ev.error === "language-not-supported") {
            const fallbackLang: VoiceLang = voiceLangRef.current === "gu-IN" ? "hi-IN" : "en-IN";
            voiceLangRef.current = fallbackLang;
            setVoiceLang(fallbackLang);
            localStorage.setItem(LANG_KEY, fallbackLang);
            restartTimerRef.current = window.setTimeout(() => {
              startRecognitionRef.current(listenKind);
            }, 150);
            return;
          }
          if (ev.error === "no-speech" && listenKind === "active" && keepLoopRef.current) {
            noSpeechRetriesRef.current += 1;
            if (noSpeechRetriesRef.current >= 3) {
              noSpeechRetriesRef.current = 0;
              keepLoopRef.current = false;
              setErrorText("અવાજ સંભળાયો નથી — ફરી માઇક દબાવો અથવા નીચે લખો.");
              setMode(handsFreeRef.current ? "wake" : "idle");
              return;
            }
            restartTimerRef.current = window.setTimeout(() => {
              if (keepLoopRef.current && panelOpenRef.current && !speakingRef.current) {
                startRecognitionRef.current("active");
              }
            }, 300);
          }
        };

        rec.onend = () => {
          if (recSessionIdRef.current !== sessionId) return;
          recognitionRef.current = null;
          if (speakingRef.current) return;
          if (listenKind === "active" && keepLoopRef.current && panelOpenRef.current) {
            restartTimerRef.current = window.setTimeout(() => {
              if (keepLoopRef.current && panelOpenRef.current && !speakingRef.current) {
                startRecognitionRef.current("active");
              }
            }, 250);
          } else if (handsFreeRef.current && !permissionDeniedRef.current && !fatalRecErrorRef.current) {
            // Keep background wake-word listening alive whether the panel is open or closed
            restartTimerRef.current = window.setTimeout(() => {
              if (handsFreeRef.current && !speakingRef.current && !keepLoopRef.current) {
                startRecognitionRef.current("wake");
              }
            }, 350);
          } else {
            setMode("idle");
          }
        };

        recognitionRef.current = rec;
        try {
          setErrorText("");
          setMode(listenKind);
          rec.start();
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Could not start voice listener";
          setErrorText(`Voice listener busy (${msg}). Click Mic again.`);
          setMode("idle");
        }
      };

      if (hadPrev) {
        restartTimerRef.current = window.setTimeout(boot, 110);
      } else {
        boot();
      }
    },
    [executeVoiceText, speakResponse, stopRecognition],
  );

  useEffect(() => {
    startRecognitionRef.current = startRecognition;
  }, [startRecognition]);

  // Keep background wake-word loop alive & self-heal if browser stops recognition silently
  useEffect(() => {
    if (hidden || !roleAllowed) return;
    if (handsFree && !panelOpen && !speakingRef.current && !permissionDeniedRef.current && !fatalRecErrorRef.current) {
      queueMicrotask(() => startRecognitionRef.current("wake"));
    } else if (!handsFree && !panelOpen) {
      stopRecognition();
      queueMicrotask(() => setMode("idle"));
    }

    const watchdog = window.setInterval(() => {
      if (
        !handsFreeRef.current ||
        speakingRef.current ||
        permissionDeniedRef.current ||
        fatalRecErrorRef.current
      ) {
        return;
      }
      if (!recognitionRef.current && !restartTimerRef.current) {
        const nextKind: "active" | "wake" =
          keepLoopRef.current && panelOpenRef.current ? "active" : "wake";
        startRecognitionRef.current(nextKind);
      }
    }, 2500);

    return () => {
      window.clearInterval(watchdog);
      if (!panelOpenRef.current && !handsFreeRef.current) stopRecognition();
    };
  }, [handsFree, hidden, panelOpen, roleAllowed, stopRecognition]);

  // Listen to global TopNavbar Mic toggle & programmatic command events
  useEffect(() => {
    if (hidden || !roleAllowed) return;
    const onToggle = (ev: Event) => {
      const detail = (ev as CustomEvent<{ openOnly?: boolean; startListening?: boolean }>).detail;
      permissionDeniedRef.current = false;
      fatalRecErrorRef.current = false;
      if (detail?.openOnly) {
        setPanelOpen(true);
        return;
      }
      if (panelOpenRef.current && mode === "active") {
        keepLoopRef.current = false;
        stopRecognition();
        if (handsFreeRef.current) {
          startRecognitionRef.current("wake");
        } else {
          setMode("idle");
        }
        return;
      }
      playWakeChime();
      setPanelOpen(true);
      keepLoopRef.current = true;
      startRecognitionRef.current("active");
    };
    const onExecute = (ev: Event) => {
      const text = (ev as CustomEvent<{ text?: string }>).detail?.text;
      if (text) void executeVoiceText(text);
    };
    window.addEventListener("shs:voice-toggle", onToggle);
    window.addEventListener("shs:voice-execute", onExecute);
    return () => {
      window.removeEventListener("shs:voice-toggle", onToggle);
      window.removeEventListener("shs:voice-execute", onExecute);
    };
  }, [executeVoiceText, hidden, mode, roleAllowed, stopRecognition]);

  const toggleHandsFree = () => {
    permissionDeniedRef.current = false;
    fatalRecErrorRef.current = false;
    const next = !handsFree;
    setHandsFree(next);
    localStorage.setItem(HANDSFREE_KEY, next ? "1" : "0");
    if (next) {
      playWakeChime();
      if (!keepLoopRef.current) startRecognition("wake");
    } else if (!panelOpen || mode === "wake") {
      stopRecognition();
      setMode("idle");
    }
  };

  const changeVoiceLang = (next: VoiceLang) => {
    setVoiceLang(next);
    localStorage.setItem(LANG_KEY, next);
    if (mode === "active" || mode === "wake") {
      const currentMode = mode;
      window.setTimeout(() => startRecognitionRef.current(currentMode), 80);
    }
  };

  const selectCandidate = (student: VoiceStudentSummary) => {
    const grOrName = student.grNumber ? `GR ${student.grNumber}` : student.nameEn;
    void executeVoiceText(grOrName);
  };

  const closePanel = () => {
    keepLoopRef.current = false;
    setPanelOpen(false);
    setInterimText("");
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    speakingRef.current = false;
    if (handsFree) {
      startRecognition("wake");
    } else {
      stopRecognition();
      setMode("idle");
    }
  };

  const statusLabel = useMemo(() => {
    if (mode === "active") return locale === "en" ? "Listening — speak now..." : "સાંભળું છું — અત્યારે બોલો...";
    if (mode === "processing") return locale === "en" ? "Understanding command..." : "તમારો આદેશ સમજું છું...";
    if (mode === "speaking") return locale === "en" ? "Speaking..." : "જવાબ આપું છું...";
    if (mode === "wake" || handsFree) return locale === "en" ? 'Hands-Free ready: say "Hey School"' : 'હેન્ડ્સ-ફ્રી ચાલુ: બોલો "હે સ્કૂલ"';
    return locale === "en" ? "Tap Mic or enable Hands-Free" : "માઇક દબાવો અથવા હેન્ડ્સ-ફ્રી ચાલુ કરો";
  }, [handsFree, locale, mode]);

  if (hidden || !roleAllowed) return null;

  return (
    <div className="print:hidden">
      {/* Floating quick orb when panel closed & hands-free active */}
      {!panelOpen && handsFree && (
        <button
          type="button"
          onClick={() => {
            playWakeChime();
            setPanelOpen(true);
            keepLoopRef.current = true;
            startRecognition("active");
          }}
          title='Hands-Free Voice Assistant ("Hey School")'
          className="fixed bottom-5 left-5 z-[60] flex items-center gap-2 rounded-full border border-emerald-400/50 bg-slate-900/95 px-3.5 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur hover:bg-slate-800"
        >
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
          </span>
          <Radio className="h-3.5 w-3.5 text-emerald-300" />
          <span>Hey School</span>
        </button>
      )}

      {/* Voice Assistant HUD */}
      {panelOpen && (
        <div
          role="dialog"
          aria-label="School Voice Assistant"
          data-testid="voice-assistant-panel"
          className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[440px] z-[75] rounded-2xl border border-slate-200 bg-white/98 shadow-2xl backdrop-blur-md overflow-hidden"
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-[#0F274D] via-[#173A6E] to-[#1D4E89] px-4 py-3 text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                  mode === "active"
                    ? "bg-rose-500 ring-4 ring-rose-400/40 animate-pulse"
                    : mode === "speaking"
                      ? "bg-emerald-500 ring-4 ring-emerald-400/35"
                      : "bg-white/15"
                }`}
              >
                {mode === "processing" ? (
                  <Loader2 className="h-4.5 w-4.5 animate-spin" />
                ) : (
                  <Sparkles className="h-4.5 w-4.5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold tracking-tight">School Voice Alexa</span>
                  {handsFree && (
                    <span className="rounded-full bg-emerald-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200 border border-emerald-300/30">
                      Hey School
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-blue-100 truncate">{statusLabel}</p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMutedSpeech((v) => !v)}
                title={mutedSpeech ? "Unmute voice reply" : "Mute voice reply"}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10 hover:text-white"
              >
                {mutedSpeech ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => void executeVoiceText("help")}
                title="Voice commands help"
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10 hover:text-white"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={closePanel}
                aria-label="Close voice assistant"
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Language + Hands-Free Wake Word Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3.5 py-2">
            <div className="flex items-center gap-1">
              {(
                [
                  { code: "gu-IN", label: "ગુજરાતી" },
                  { code: "hi-IN", label: "हिन्दी" },
                  { code: "en-IN", label: "English" },
                ] as { code: VoiceLang; label: string }[]
              ).map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => changeVoiceLang(item.code)}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                    voiceLang === item.code
                      ? "bg-[#173A6E] text-white shadow-sm"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-testid="voice-handsfree-toggle"
              onClick={toggleHandsFree}
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border transition ${
                handsFree
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Radio className={`h-3 w-3 ${handsFree ? "text-emerald-600" : "text-slate-400"}`} />
              <span>{handsFree ? 'Wake Word ON ("Hey School")' : 'Enable "Hey School"'}</span>
            </button>
          </div>

          {/* Transcript & Assistant Reply Body */}
          <div className="max-h-[55vh] overflow-y-auto p-3.5 space-y-3">
            {!speechSupported && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Browser speech recognition is unavailable here. Use Chrome/Edge for voice, or type commands below.
              </div>
            )}

            {(interimText || lastHeard) && (
              <div className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-700">
                <span className="font-semibold text-slate-500">You: </span>
                <span>{interimText || lastHeard}</span>
              </div>
            )}

            {planSummary && (
              <div
                data-testid="voice-command-plan"
                className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[11px] font-medium text-emerald-900"
              >
                <span className="font-bold">Auto Plan: </span>
                <span>{planSummary}</span>
              </div>
            )}

            {replyText && (
              <div
                data-testid="voice-assistant-reply"
                className="rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2.5 text-xs leading-relaxed text-slate-800"
              >
                <span className="font-semibold text-[#173A6E]">School Assistant: </span>
                <span>{replyText}</span>
              </div>
            )}

            {errorText && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {errorText}
              </div>
            )}

            {/* Disambiguation candidates */}
            {candidates.length > 1 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-500">
                  {locale === "en" ? "Select matching student:" : "મળતા વિદ્યાર્થી પસંદ કરો:"}
                </p>
                <div className="grid gap-1.5">
                  {candidates.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => selectCandidate(c)}
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left text-xs hover:border-blue-400 hover:bg-blue-50/40"
                    >
                      <span className="font-semibold text-slate-800">
                        {locale === "en" ? c.nameEn : c.nameGu}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        GR {c.grNumber || "-"} · Std {c.standard || "-"}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Active Student Summary + Clickable Document/Action List */}
            {activeStudent && (
              <div
                data-testid="voice-active-student"
                className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <UserCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate">
                        {locale === "en" ? activeStudent.nameEn : activeStudent.nameGu}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      GR: <strong>{activeStudent.grNumber || "-"}</strong> · Roll:{" "}
                      <strong>{activeStudent.rollNumber || "-"}</strong> · Std:{" "}
                      <strong>
                        {activeStudent.standard || "-"}
                        {activeStudent.division ? `-${activeStudent.division}` : ""}
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStudent(null);
                      setActions([]);
                      setExams([]);
                      sessionStorage.removeItem(STUDENT_KEY);
                      sessionStorage.removeItem(ACTIONS_KEY);
                    }}
                    className="text-[10px] font-medium text-slate-500 hover:text-slate-800 underline"
                  >
                    Clear
                  </button>
                </div>

                {/* Exam Selector for voice marks entry */}
                {exams.length > 0 && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <GraduationCap className="h-3.5 w-3.5 text-[#173A6E] shrink-0" />
                    <select
                      value={selectedExamId}
                      onChange={(e) => setSelectedExamId(e.target.value)}
                      className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700"
                    >
                      {exams.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.name} ({ex.academicYear})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {actions.length > 0 && (
                  <div className="grid grid-cols-2 gap-1.5" data-testid="voice-student-actions">
                    {actions.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => {
                          keepLoopRef.current = false;
                          router.push(act.href);
                        }}
                        className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-800 hover:border-[#173A6E] hover:bg-blue-50/50 transition"
                      >
                        <FileText className="h-3 w-3 text-[#173A6E] shrink-0" />
                        <span className="truncate">
                          {locale === "en" ? act.label : act.labelGu}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Quick Voice Chips */}
            <div className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                {locale === "en" ? "Try saying or tapping" : "બોલો અથવા ક્લિક કરો"}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(activeStudent
                  ? [
                      "લિવિંગ સર્ટિફિકેટ ખોલો",
                      "બોનાફાઇડ સર્ટિફિકેટ",
                      "ગુજરાતીમાં 85 માર્ક્સ ઉમેરો",
                      "વતન વ્યારા લખો",
                      "પ્રિન્ટ કરો",
                    ]
                  : [
                      "આજની હાજરી કેટલી છે",
                      "GR 6731",
                      "રિઝલ્ટ ખોલો",
                      "વિદ્યાર્થીઓ બતાવો",
                      "ઇવેન્ટ પાસ",
                      "સ્ટાફ પગાર",
                    ]
                ).map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void executeVoiceText(chip)}
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-700 hover:border-blue-400 hover:bg-blue-50"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Footer: Mic Trigger + Text Fallback Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!manualInput.trim()) return;
              const cmd = manualInput.trim();
              setManualInput("");
              void executeVoiceText(cmd);
            }}
            className="flex items-center gap-2 border-t border-slate-200 bg-slate-50 p-2.5"
          >
            <button
              type="button"
              data-testid="voice-mic-action"
              onClick={() => {
                permissionDeniedRef.current = false;
                fatalRecErrorRef.current = false;
                if (mode === "active") {
                  keepLoopRef.current = false;
                  stopRecognition();
                  if (handsFree) {
                    startRecognition("wake");
                  } else {
                    setMode("idle");
                  }
                } else {
                  playWakeChime();
                  keepLoopRef.current = true;
                  startRecognition("active");
                }
              }}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white shadow transition ${
                mode === "active"
                  ? "bg-rose-600 hover:bg-rose-700 animate-pulse"
                  : "bg-[#173A6E] hover:bg-[#0F274D]"
              }`}
              title={mode === "active" ? "Pause listening" : "Start speaking"}
            >
              {mode === "active" ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            <input
              type="text"
              data-testid="voice-text-input"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder={
                locale === "en"
                  ? "Speak or type command (e.g. GR 6731)..."
                  : "બોલો અથવા લખો (દા.ત. GR 6731)..."
              }
              className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#173A6E]"
            />

            <button
              type="submit"
              data-testid="voice-send-button"
              aria-label="Run voice command"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-white hover:bg-slate-900"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
