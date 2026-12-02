"use client";

import { useId, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { GujaratiImeInput } from "@/components/forms/gujarati-ime-input";
import { useT } from "@/i18n/locale-provider";

type BilingualNameFieldProps = {
  label: string;
  enValue: string;
  guValue: string;
  onEnChange: (value: string) => void;
  onGuChange: (value: string) => void;
  guTouched: boolean;
  onGuTouched: () => void;
  required?: boolean;
  enPlaceholder?: string;
  syncFromLatin?: boolean;
  headerExtra?: ReactNode;
};

export function BilingualNameField({
  label,
  enValue,
  guValue,
  onEnChange,
  onGuChange,
  guTouched,
  onGuTouched,
  required,
  enPlaceholder,
  syncFromLatin,
  headerExtra,
}: BilingualNameFieldProps) {
  const t = useT();
  const enId = useId();
  const guId = useId();

  const handleEnChange = (value: string) => {
    onEnChange(value);
    // Gujarati field syncs via latinSource + suggestions
  };

  const handleGuChange = (value: string) => {
    onGuChange(value);
  };

  return (
    <div className="min-w-0 rounded-xl border border-slate-200/90 bg-gradient-to-br from-slate-50/75 to-white p-3 shadow-2xs transition-colors hover:border-teal-300/80 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {headerExtra ?? <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">EN · ગુજરાતી</span>}
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-3 [&>*]:min-w-0 sm:grid-cols-2">
        <Input
          id={enId}
          label={`${label} (${t("fields.nameEnglish")})`}
          required={required}
          value={enValue}
          placeholder={enPlaceholder || t("fields.nameEnglishHint")}
          onChange={(e) => handleEnChange(e.target.value)}
          className="font-sans"
          autoComplete="off"
        />
        <GujaratiImeInput
          id={guId}
          label={`${label} (${t("fields.nameGujarati")})`}
          required={required}
          value={guValue}
          latinSource={enValue}
          syncFromLatin={syncFromLatin ?? !guTouched}
          onChange={handleGuChange}
          onManualGuEdit={onGuTouched}
        />
      </div>
    </div>
  );
}
