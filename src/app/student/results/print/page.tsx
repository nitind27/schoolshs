"use client";

import Link from "next/link";
import { ShieldAlert, ArrowLeft, FileBadge2, Phone, Award } from "lucide-react";
import { useStudentData, StudentLoading, StudentError } from "@/components/student-portal/student-portal-ui";

export default function StudentPrintGuardPage() {
  const { student, loading, error } = useStudentData();

  if (loading) return <StudentLoading />;
  if (error || !student) return <StudentError message={error || "Failed to load"} />;

  const phone = student.school?.phone || null;

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4">
      <div className="max-w-lg w-full rounded-3xl border border-amber-200 bg-white p-7 text-center shadow-lg">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 border border-amber-200">
          <ShieldAlert className="h-8 w-8" />
        </div>
        <h1 className="text-xl font-extrabold text-slate-900">
          અસલ પ્રિન્ટ માર્કશીટ માટે શાળા એડમિનનો સંપર્ક કરો
        </h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          વિદ્યાર્થી પેનલ પરથી સીધી માર્કશીટ પ્રિન્ટ બંધ રાખવામાં આવી છે. જો તમને સહી-સિક્કાવાળી અસલ પ્રિન્ટ માર્કશીટ જોઈએ છે, તો શાળા એડમિન / ઓફિસનો સંપર્ક કરો અથવા ઓનલાઈન વિનંતી મોકલો.
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Link
            href="/student/requests"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-teal-700"
          >
            <FileBadge2 className="h-4 w-4" />
            માર્કશીટ માટે વિનંતી મોકલો
          </Link>
          <Link
            href="/student/results"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
          >
            <Award className="h-4 w-4" />
            પરિણામ & QR Verify જુઓ
          </Link>
        </div>

        {phone && (
          <div className="mt-4">
            <a
              href={`tel:${phone}`}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-700 hover:underline"
            >
              <Phone className="h-3.5 w-3.5" />
              શાળા ઓફિસ ફોન: {phone}
            </a>
          </div>
        )}

        <div className="mt-5 pt-4 border-t border-slate-100">
          <Link
            href="/student"
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> ડેશબોર્ડ પર પાછા જાઓ
          </Link>
        </div>
      </div>
    </div>
  );
}
