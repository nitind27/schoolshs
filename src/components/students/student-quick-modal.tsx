"use client";

import Link from "next/link";
import {
  Ban,
  BarChart3,
  Calendar,
  CreditCard,
  Edit,
  ExternalLink,
  Layers,
  Phone,
  Play,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import type { Student, SchoolClass } from "@/generated/prisma/client";
import { Badge, CategoryBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InfoModal } from "@/components/ui/info-modal";
import { genderShort, normalizeGender } from "@/lib/gender-utils";
import { studentPendingReasons } from "@/lib/student-list-filters";
import { studentDisplayFatherName, studentListName } from "@/lib/student-names";
import { cn } from "@/lib/utils";

type StudentRow = Student & {
  schoolClass?: Pick<
    SchoolClass,
    "id" | "name" | "standard" | "section" | "stream" | "academicYear"
  > | null;
};

function maskAadhaar(value?: string | null) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length < 4) return value || "—";
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

export function StudentQuickPreviewModal({
  student,
  classDisplay,
  onClose,
  onAssignClass,
  onDeactivate,
  showAutoApply = false,
}: {
  student: StudentRow | null;
  classDisplay: string;
  onClose: () => void;
  onAssignClass: () => void;
  onDeactivate: () => void;
  showAutoApply?: boolean;
}) {
  if (!student) return null;
  const fullName = studentListName(student);
  const father = studentDisplayFatherName(student);
  const reasons = studentPendingReasons(student);
  const gNorm = normalizeGender(student.gender);

  return (
    <InfoModal
      isOpen={Boolean(student)}
      onClose={onClose}
      title={fullName}
      eyebrow={`GR: ${student.grNumber || "—"} · Roll: ${student.rollNumber || "—"}`}
      wide
    >
      <div className="space-y-4">
        {/* Identity Banner */}
        <div className="rounded-2xl border border-[#0f294a]/15 bg-gradient-to-br from-[#08172b] via-[#0f294a] to-[#0d4a5a] p-4 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 border border-white/20 text-lg font-black text-amber-300">
              {fullName.trim().charAt(0) || "?"}
            </div>
            <div className="min-w-0">
              <p className="truncate text-base font-black text-white">{fullName}</p>
              {father && (
                <p className="text-xs text-sky-200 truncate">પિતા: {father}</p>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-bold text-white">
                  {classDisplay}
                </span>
                <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                  {genderShort(gNorm)}
                </span>
                {student.category && <CategoryBadge category={student.category} />}
              </div>
            </div>
          </div>
          <Badge status={student.status} />
        </div>

        {/* Info Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <span className="block text-[10px] font-bold text-slate-500">GR નંબર</span>
            <strong className="mt-0.5 block font-mono text-sm text-slate-900">
              {student.grNumber || "—"}
            </strong>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <span className="block text-[10px] font-bold text-slate-500">રોલ નંબર</span>
            <strong className="mt-0.5 block font-mono text-sm text-slate-900">
              {student.rollNumber || "—"}
            </strong>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <span className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
              <Phone className="h-3 w-3" /> મોબાઈલ
            </span>
            <strong className="mt-0.5 block font-mono text-sm text-slate-900">
              {student.mobileNumber || "—"}
            </strong>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <span className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
              <Calendar className="h-3 w-3" /> જન્મ તારીખ
            </span>
            <strong className="mt-0.5 block text-sm text-slate-900">
              {student.dateOfBirth || "—"}
            </strong>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between">
            <span className="font-bold text-slate-600 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-teal-600" />
              આધાર નંબર
            </span>
            <span className="font-mono font-bold text-slate-800">
              {maskAadhaar(student.aadhaarNumber)}
            </span>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between">
            <span className="font-bold text-slate-600 flex items-center gap-1.5">
              <UserCheck className="h-4 w-4 text-sky-600" />
              પ્રોફાઈલ / દસ્તાવેજ
            </span>
            <span
              className={cn(
                "font-bold",
                reasons.length ? "text-amber-700" : "text-emerald-700",
              )}
            >
              {reasons.length ? `${reasons.length} અધૂરું` : "પૂર્ણ (Ready)"}
            </span>
          </div>
        </div>

        {/* Actions Grid */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
          <div className="flex flex-wrap gap-2">
            <Link href={`/students/${student.id}`}>
              <Button type="button" size="sm">
                <ExternalLink className="h-3.5 w-3.5" />
                પૂરી પ્રોફાઈલ
              </Button>
            </Link>
            <Link href={`/students/${student.id}/edit`}>
              <Button type="button" size="sm" variant="secondary">
                <Edit className="h-3.5 w-3.5" />
                સુધારો (Edit)
              </Button>
            </Link>
            <Link href={`/students/${student.id}/analysis`}>
              <Button type="button" size="sm" variant="outline">
                <BarChart3 className="h-3.5 w-3.5 text-indigo-600" />
                વિશ્લેષણ
              </Button>
            </Link>
            <Link href={`/id-cards?studentId=${student.id}`}>
              <Button type="button" size="sm" variant="outline">
                <CreditCard className="h-3.5 w-3.5 text-pink-600" />
                ID કાર્ડ
              </Button>
            </Link>
            {showAutoApply && (
              <Link href={`/auto-apply?ids=${student.id}`}>
                <Button type="button" size="sm" variant="outline">
                  <Play className="h-3.5 w-3.5 text-emerald-600" />
                  ઓટો ફોર્મ
                </Button>
              </Link>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onClose();
                onAssignClass();
              }}
            >
              <Layers className="h-3.5 w-3.5 text-teal-600" />
              વિભાગ બદલો
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="text-amber-800 border-amber-200 hover:bg-amber-50"
              onClick={() => {
                onClose();
                onDeactivate();
              }}
            >
              <Ban className="h-3.5 w-3.5" />
              નિષ્ક્રિય
            </Button>
          </div>
        </div>
      </div>
    </InfoModal>
  );
}
