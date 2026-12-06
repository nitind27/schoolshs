"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  BookMarked,
  Briefcase,
  Edit,
  GraduationCap,
  IndianRupee,
  KeyRound,
  Mail,
  Phone,
  Receipt,
  ShieldCheck,
} from "lucide-react";
import type { Staff } from "@/generated/prisma/client";
import { ClickableStaffPhoto } from "@/components/staff/staff-photo-lightbox";
import { Button } from "@/components/ui/button";
import { InfoModal } from "@/components/ui/info-modal";
import { Spinner } from "@/components/ui/loader";
import { getStaffRoleWork } from "@/lib/constants";
import { shapeGujaratiForDisplay } from "@/lib/gujarati/gujarati-script";
import { staffPhotoPublicUrl } from "@/lib/staff-photo";
import { cn } from "@/lib/utils";

type DetailedStaff = Staff & {
  _count?: { classes: number; supervisorClasses?: number };
  classes?: Array<{
    id: string;
    name: string;
    standard: string;
    section: string;
    _count?: { students: number };
  }>;
};

function maskNumber(val?: string | null) {
  const digits = String(val || "").replace(/\s/g, "");
  if (digits.length < 4) return val || "—";
  return `XXXX-${digits.slice(-4)}`;
}

export function StaffQuickPreviewModal({
  staff,
  isAdmin,
  onClose,
}: {
  staff: (Staff & { _count?: { classes: number; supervisorClasses?: number } }) | null;
  isAdmin: boolean;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<DetailedStaff | null>(null);
  const [loading, setLoading] = useState(false);

  const staffId = staff?.id || "";
  useEffect(() => {
    if (!staffId) return;
    let cancelled = false;
    const tmr = window.setTimeout(() => setLoading(true), 0);
    fetch(`/api/staff/${staffId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(tmr);
    };
  }, [staffId]);

  if (!staff) return null;
  const row = detail?.id === staff.id ? detail : staff;
  const fullNameEn = [row.firstName, row.lastName].filter(Boolean).join(" ").trim();
  const fullNameGu = shapeGujaratiForDisplay(
    [row.firstNameGu, row.lastNameGu].filter(Boolean).join(" ").trim(),
  );
  const displayName = fullNameGu || fullNameEn || "Staff Member";
  const initial = (row.firstName || row.lastName || "S").charAt(0).toUpperCase();
  const photoSrc = staffPhotoPublicUrl(row.photoPath);
  const roleWork = getStaffRoleWork(row.designation);
  const assignedClasses = detail?.id === staff.id ? detail.classes || [] : [];

  return (
    <InfoModal
      isOpen={Boolean(staff)}
      onClose={onClose}
      title={displayName}
      eyebrow={[row.designation, row.employeeId].filter(Boolean).join(" · ")}
      wide
    >
      <div className="space-y-4">
        {/* Royal Navy Identity Header */}
        <div className="rounded-2xl border border-[#0f294a]/20 bg-gradient-to-br from-[#08172b] via-[#0f294a] to-[#0d4a5a] p-4 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <ClickableStaffPhoto
              src={photoSrc}
              name={displayName}
              subtitle={[row.designation, row.employeeId].filter(Boolean).join(" · ")}
              initial={initial}
            />
            <div className="min-w-0">
              <p className="truncate text-base font-black text-white">{displayName}</p>
              {fullNameGu && fullNameEn && (
                <p className="truncate text-xs text-sky-200">{fullNameEn}</p>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-bold text-amber-300 font-mono">
                  {row.employeeId || "No Code"}
                </span>
                <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-bold text-white">
                  {row.designation || "—"}
                </span>
                {row.department && (
                  <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-sky-100">
                    {row.department}
                  </span>
                )}
              </div>
            </div>
          </div>
          <span
            className={cn(
              "rounded-full px-2.5 py-1 text-xs font-extrabold",
              row.isActive
                ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                : "bg-slate-500/25 text-slate-200 border border-slate-400/40",
            )}
          >
            {row.isActive ? "સક્રિય (Active)" : "નિષ્ક્રિય (Inactive)"}
          </span>
        </div>

        {/* Contact & Service Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <span className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
              <Phone className="h-3 w-3" /> મોબાઈલ
            </span>
            <strong className="mt-0.5 block font-mono text-sm text-slate-900">
              {row.mobileNumber || "—"}
            </strong>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <span className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
              <IndianRupee className="h-3 w-3" /> માસિક પગાર
            </span>
            <strong className="mt-0.5 block text-sm font-black text-emerald-700 tabular-nums">
              {row.monthlySalary && row.monthlySalary > 0
                ? `₹${Math.round(row.monthlySalary).toLocaleString("en-IN")}`
                : "—"}
            </strong>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <span className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
              <Award className="h-3 w-3" /> લાયકાત
            </span>
            <strong className="mt-0.5 block truncate text-xs font-bold text-slate-900">
              {row.qualification || "—"}
            </strong>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <span className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
              <ShieldCheck className="h-3 w-3" /> Pay Level / PAN
            </span>
            <strong className="mt-0.5 block truncate font-mono text-xs font-bold text-slate-900">
              {row.payLevel || maskNumber(row.panNumber)}
            </strong>
          </div>
        </div>

        {row.email && (
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
            <span className="flex items-center gap-1.5 font-bold text-slate-600">
              <Mail className="h-3.5 w-3.5 text-sky-600" />
              લોગિન ઈમેલ
            </span>
            <span className="font-mono font-semibold text-slate-900 break-all">
              {row.email}
            </span>
          </div>
        )}

        {/* Role Duties & Assigned Classes */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
            <p className="flex items-center gap-1.5 text-xs font-black text-slate-800">
              <Briefcase className="h-3.5 w-3.5 text-teal-600" />
              મુખ્ય કામગીરી (Role Work)
            </p>
            <ul className="space-y-1 text-xs text-slate-600">
              {(roleWork.length ? roleWork : ["General school operations"]).map((w) => (
                <li key={w} className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-teal-500 shrink-0" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
            <p className="flex items-center gap-1.5 text-xs font-black text-slate-800">
              <GraduationCap className="h-3.5 w-3.5 text-indigo-600" />
              સોંપાયેલ વર્ગો ({assignedClasses.length})
            </p>
            {loading ? (
              <div className="flex items-center gap-2 py-2 text-xs text-slate-500">
                <Spinner size="sm" />
                લોડ થઈ રહ્યું છે...
              </div>
            ) : !assignedClasses.length ? (
              <p className="text-xs text-slate-500">કોઈ વર્ગ સોંપાયેલ નથી</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {assignedClasses.map((cls) => (
                  <Link
                    key={cls.id}
                    href={`/classes/${cls.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-900 hover:bg-indigo-100"
                  >
                    {cls.name}
                    {typeof cls._count?.students === "number" && (
                      <span className="opacity-70">({cls._count.students})</span>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2 pt-2.5 border-t border-slate-200 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <Link href={`/staff/${row.id}/edit`} className="col-span-2 sm:col-span-1">
              <Button type="button" size="sm" className="w-full sm:w-auto">
                <Edit className="h-3.5 w-3.5" />
                વિગત સુધારો (Edit)
              </Button>
            </Link>
            {isAdmin && (
              <Link href={`/staff/${row.id}/account`}>
                <Button type="button" size="sm" variant="secondary" className="w-full sm:w-auto">
                  <KeyRound className="h-3.5 w-3.5" />
                  લોગિન / પાસવર્ડ
                </Button>
              </Link>
            )}
            <Link href="/staff/salary-slip">
              <Button type="button" size="sm" variant="outline" className="w-full sm:w-auto">
                <Receipt className="h-3.5 w-3.5 text-emerald-700" />
                પગાર સ્લિપ
              </Button>
            </Link>
            <Link href="/staff/register" className={cn(!isAdmin && "col-span-1")}>
              <Button type="button" size="sm" variant="outline" className="w-full sm:w-auto">
                <BookMarked className="h-3.5 w-3.5 text-indigo-700" />
                સર્વિસ રજિસ્ટર
              </Button>
            </Link>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onClose}
            className="w-full sm:w-auto"
          >
            બંધ કરો
          </Button>
        </div>
      </div>
    </InfoModal>
  );
}
