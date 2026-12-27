"use client";

import { useEffect, useState } from "react";
import { Mic, Radio } from "lucide-react";

const STAFF_VOICE_ROLES = new Set([
  "school_admin",
  "teacher",
  "clerk",
  "supervisor",
  "ca",
  "super_admin",
]);

export function NavbarVoiceButton({ role }: { role?: string }) {
  const [state, setState] = useState({
    handsFree: false,
    listening: false,
    panelOpen: false,
  });

  useEffect(() => {
    const onState = (ev: Event) => {
      const d = (ev as CustomEvent<{ handsFree?: boolean; listening?: boolean; panelOpen?: boolean }>).detail;
      if (!d) return;
      setState({
        handsFree: Boolean(d.handsFree),
        listening: Boolean(d.listening),
        panelOpen: Boolean(d.panelOpen),
      });
    };
    window.addEventListener("shs:voice-handsfree-state", onState);
    return () => window.removeEventListener("shs:voice-handsfree-state", onState);
  }, []);

  if (!role || !STAFF_VOICE_ROLES.has(role)) return null;

  return (
    <button
      type="button"
      data-testid="navbar-voice-mic"
      onClick={() =>
        window.dispatchEvent(
          new CustomEvent("shs:voice-toggle", { detail: { startListening: true } }),
        )
      }
      title={
        state.handsFree
          ? 'Voice Assistant ("Hey School" ON) — Click to speak'
          : "Voice Assistant (Speak Gujarati / Hindi / English)"
      }
      aria-label="School Voice Assistant"
      className={`tn-tool-btn relative ${
        state.listening
          ? "!bg-rose-50 !text-rose-600 !border-rose-300 ring-2 ring-rose-400/40"
          : state.handsFree
            ? "!bg-emerald-50 !text-emerald-700 !border-emerald-300"
            : ""
      }`}
    >
      {state.listening ? (
        <Mic className="h-[17px] w-[17px] animate-pulse" />
      ) : state.handsFree ? (
        <Radio className="h-[17px] w-[17px]" />
      ) : (
        <Mic className="h-[17px] w-[17px]" />
      )}
      {(state.listening || state.handsFree) && (
        <span
          className={`absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full ${
            state.listening ? "bg-rose-500 animate-ping" : "bg-emerald-500"
          }`}
        />
      )}
    </button>
  );
}
