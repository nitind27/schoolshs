"use client";

import { useEffect, useState } from "react";
import { Building2, BookOpen, UserCheck, Phone, Mail, Globe, MapPin } from "lucide-react";
import {
  useStudentData,
  StudentLoading,
  StudentError,
  StudentPageHeader,
  StudentSection,
  StudentField,
  StudentEmptyState,
} from "@/components/student-portal/student-portal-ui";

type SchoolOverviewResponse = {
  academicYear: string;
  school: {
    name: string;
    nameGu: string | null;
    code: string;
    district: string | null;
    taluka: string | null;
    city: string | null;
    pincode: string | null;
    address: string | null;
    phone: string | null;
    alternatePhone: string | null;
    email: string | null;
    website: string | null;
    principalName: string | null;
    schoolType: string | null;
    boardAffiliation: string | null;
    udiseCode: string | null;
  };
  classInfo: {
    id: string | null;
    name: string;
    standard: string;
    section: string;
    stream: string;
  };
  classTeacher: {
    id: string;
    name: string;
    designation: string | null;
    subject: string | null;
    phone: string | null;
  } | null;
  subjects: {
    id: string;
    name: string;
    code: string;
    shortName: string;
    type: string;
    maxMarks: number;
    teacherName: string | null;
  }[];
};

export default function StudentSchoolPage() {
  const { loading: ctxLoading, error: ctxError } = useStudentData();
  const [data, setData] = useState<SchoolOverviewResponse | null>(null);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    const id = window.setTimeout(async () => {
      setFetching(true);
      try {
        const res = await fetch("/api/student-portal/school", { cache: "no-store" });
        if (res.ok) {
          setData(await res.json());
        }
      } finally {
        setFetching(false);
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  if (ctxLoading) return <StudentLoading />;
  if (ctxError) return <StudentError message={ctxError} />;

  return (
    <div className="space-y-6 max-w-5xl pb-10">
      <StudentPageHeader
        backHref="/student"
        backLabel="ડેશબોર્ડ / Dashboard"
        icon={Building2}
        title="મારા વિષયો, શિક્ષકો & શાળા માહિતી"
        subtitle="તમારા વર્ગના વિષયો, વિષય શિક્ષક, વર્ગ શિક્ષક અને શાળાની સત્તાવાર વિગતો"
      />

      {fetching || !data ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          માહિતી લોડ થઈ રહી છે...
        </div>
      ) : (
        <>
          {/* Class Teacher Highlight */}
          <StudentSection
            title={`મારો વર્ગ — ${data.classInfo.name}`}
            description={`શૈક્ષણિક વર્ષ: ${data.academicYear}`}
            icon={UserCheck}
          >
            {data.classTeacher ? (
              <div className="flex flex-col gap-4 rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-50/70 via-white to-sky-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                    વર્ગ શિક્ષક / Class Teacher
                  </span>
                  <h3 className="mt-1.5 text-lg font-extrabold text-slate-900">
                    {data.classTeacher.name}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {data.classTeacher.designation || "Class Teacher"}
                    {data.classTeacher.subject ? ` · વિષય: ${data.classTeacher.subject}` : ""}
                  </p>
                </div>
                {data.classTeacher.phone && (
                  <a
                    href={`tel:${data.classTeacher.phone}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 self-start sm:self-auto"
                  >
                    <Phone className="h-4 w-4" />
                    {data.classTeacher.phone}
                  </a>
                )}
              </div>
            ) : (
              <p className="text-sm text-slate-500">વર્ગ શિક્ષકની વિગત નિર્ધારિત નથી.</p>
            )}
          </StudentSection>

          {/* Subjects & Subject Teachers */}
          <StudentSection
            title={`વર્ગના વિષયો & વિષય શિક્ષકો (${data.subjects.length})`}
            description="અભ્યાસક્રમના વિષયો, કુલ ગુણ અને વિષય શીખવનાર શિક્ષક"
            icon={BookOpen}
          >
            {data.subjects.length === 0 ? (
              <StudentEmptyState
                icon={BookOpen}
                title="હજી વિષયો ઉમેરાયેલા નથી"
                description="તમારા વર્ગના વિષયો સેટ થશે એટલે અહીં દેખાશે."
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.subjects.map((sub) => (
                  <div
                    key={sub.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-extrabold text-slate-900">{sub.name}</h3>
                        <p className="text-[11px] font-mono text-slate-400">Code: {sub.code}</p>
                      </div>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                        {sub.type === "grade" ? "ગ્રેડ / Grade" : `${sub.maxMarks} ગુણ`}
                      </span>
                    </div>
                    <p className="mt-2.5 text-xs font-semibold text-teal-800">
                      {sub.teacherName
                        ? `શિક્ષક: ${sub.teacherName}`
                        : "વિષય શિક્ષક: ટાઈમટેબલ મુજબ"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </StudentSection>

          {/* School Official Directory */}
          <StudentSection
            title="શાળાની સત્તાવાર માહિતી & સંપર્ક"
            description="આચાર્ય, UDISE કોડ, બોર્ડ અને ઓફિસ સંપર્ક વિગતો"
            icon={Building2}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <StudentField
                label="શાળાનું નામ / School Name"
                value={data.school.nameGu ? `${data.school.nameGu} (${data.school.name})` : data.school.name}
                fullWidth
              />
              <StudentField label="શાળા કોડ / School Code" value={data.school.code} copyable />
              <StudentField label="UDISE Code" value={data.school.udiseCode || "—"} copyable />
              <StudentField label="આચાર્ય / Principal" value={data.school.principalName || "—"} />
              <StudentField
                label="બોર્ડ / Board"
                value={data.school.boardAffiliation || "GSEB / Gujarat Board"}
              />
              <StudentField
                label="ઓફિસ ફોન / Helpline"
                value={
                  data.school.phone ? (
                    <a href={`tel:${data.school.phone}`} className="text-teal-700 font-bold hover:underline">
                      {data.school.phone}
                      {data.school.alternatePhone ? ` / ${data.school.alternatePhone}` : ""}
                    </a>
                  ) : (
                    "—"
                  )
                }
                icon={Phone}
              />
              <StudentField
                label="ઈમેલ / Email"
                value={
                  data.school.email ? (
                    <a href={`mailto:${data.school.email}`} className="text-teal-700 hover:underline">
                      {data.school.email}
                    </a>
                  ) : (
                    "—"
                  )
                }
                icon={Mail}
              />
              <StudentField
                label="સરનામું / Address"
                value={
                  [
                    data.school.address,
                    data.school.city,
                    data.school.taluka,
                    data.school.district,
                    data.school.pincode,
                  ]
                    .filter(Boolean)
                    .join(", ") || "—"
                }
                fullWidth
                icon={MapPin}
              />
              {data.school.website && (
                <StudentField
                  label="વેબસાઈટ / Website"
                  value={
                    <a
                      href={data.school.website}
                      target="_blank"
                      rel="noreferrer"
                      className="text-teal-700 hover:underline"
                    >
                      {data.school.website}
                    </a>
                  }
                  icon={Globe}
                />
              )}
            </div>
          </StudentSection>
        </>
      )}
    </div>
  );
}
