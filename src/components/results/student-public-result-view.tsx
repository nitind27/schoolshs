"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { GraduationCap, ShieldCheck } from "lucide-react";
import {
  SongadhPragatiPatrakCard,
  type PragatiPatrakCardData,
} from "@/components/results/songadh-pragati-patrak";
import {
  AnnualResultCard,
  type ResultCardData,
} from "@/components/results/annual-result-card";
import { SongadhSecondaryAnnualCards } from "@/components/results/songadh-secondary-annual-card";
import {
  HigherSecondaryMidResultCards,
  type HigherSecondaryTermPrintData,
} from "@/components/results/higher-secondary-mid-result-card";
import type { StudentPublicResultViewData } from "@/lib/results/load-student-result-view";

function ScaledCardStage({
  naturalWidthPx,
  children,
}: {
  naturalWidthPx: number;
  children: ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [scaledHeight, setScaledHeight] = useState<number | null>(null);

  useEffect(() => {
    const updateScale = () => {
      const hostW = hostRef.current?.clientWidth || naturalWidthPx;
      const nextScale = Math.min(1, Math.max(0.32, (hostW - 8) / naturalWidthPx));
      setScale(nextScale);
      const naturalH = innerRef.current?.scrollHeight || 0;
      if (naturalH > 0) setScaledHeight(Math.ceil(naturalH * nextScale) + 8);
    };
    updateScale();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(updateScale)
        : null;
    if (ro && hostRef.current) ro.observe(hostRef.current);
    if (ro && innerRef.current) ro.observe(innerRef.current);
    window.addEventListener("resize", updateScale);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updateScale);
    };
  }, [naturalWidthPx]);

  return (
    <div
      ref={hostRef}
      className="w-full overflow-hidden flex justify-center"
      style={scaledHeight ? { height: `${scaledHeight}px` } : undefined}
    >
      <div
        ref={innerRef}
        style={{
          width: `${naturalWidthPx}px`,
          transform: `scale(${scale})`,
          transformOrigin: "top center",
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function StudentPublicResultView({
  data,
}: {
  data: StudentPublicResultViewData;
}) {
  const stdSec = [data.student.standard, data.student.section]
    .filter(Boolean)
    .join("-");

  return (
    <div className="min-h-screen bg-slate-100 py-3 px-2 sm:py-6 sm:px-4">
      <div className="mx-auto max-w-4xl space-y-3">
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 border border-teal-200 text-teal-700">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">
                {data.school.nameGu}
              </p>
              <p className="text-xs text-slate-600 truncate">
                {data.student.nameGu || data.student.nameEn}
                {stdSec ? ` · ધો. ${stdSec}` : ""}
                {data.exam.termLabelGu ? ` · ${data.exam.termLabelGu}` : ""}
                {data.exam.academicYear ? ` (${data.exam.academicYear})` : ""}
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            અધિકૃત પરિણામ · Official Result
          </span>
        </div>

        <div className="rounded-2xl bg-slate-200/70 p-2 sm:p-4 border border-slate-200/90 shadow-inner">
          {data.renderKind === "pragati" ? (
            <ScaledCardStage naturalWidthPx={794}>
              <SongadhPragatiPatrakCard
                data={data.cardData as unknown as PragatiPatrakCardData}
              />
            </ScaledCardStage>
          ) : data.renderKind === "songadh_secondary" ? (
            <ScaledCardStage naturalWidthPx={794}>
              <SongadhSecondaryAnnualCards
                cards={[data.cardData as unknown as ResultCardData]}
                orientation="portrait"
              />
            </ScaledCardStage>
          ) : data.renderKind === "hs_term" && data.hsTermPrintData ? (
            <ScaledCardStage naturalWidthPx={794}>
              <HigherSecondaryMidResultCards
                data={data.hsTermPrintData as HigherSecondaryTermPrintData}
                orientation="portrait"
              />
            </ScaledCardStage>
          ) : (
            <ScaledCardStage naturalWidthPx={680}>
              <AnnualResultCard
                data={data.cardData as unknown as ResultCardData}
              />
            </ScaledCardStage>
          )}
        </div>
      </div>
    </div>
  );
}
