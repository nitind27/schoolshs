"use client";

import { useState } from "react";
import {
  useStudentData,
  StudentLoading,
  StudentError,
  StudentPageHeader,
  StudentSection,
  StudentField,
  StudentDigitalIdModal,
} from "@/components/student-portal/student-portal-ui";
import {
  User,
  GraduationCap,
  Users,
  MapPin,
  IdCard,
  Building2,
  Calendar,
  Phone,
  Mail,
  IndianRupee,
  Fingerprint,
  Edit3,
  Save,
  X,
  KeyRound,
  Eye,
  EyeOff,
  Landmark,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { useT } from "@/i18n/locale-provider";
import { studentFullNameGu, studentFullNameEn } from "@/lib/student-names";

type SelfEditForm = {
  mobileNumber: string;
  email: string;
  bloodGroup: string;
  birthPlace: string;
  apaarId: string;
  currentAddress: string;
  currentCity: string;
  currentDistrict: string;
  currentPincode: string;
  permanentAddress: string;
  permanentCity: string;
  permanentDistrict: string;
  permanentPincode: string;
  bankName: string;
  branchName: string;
  accountHolderName: string;
  accountNumber: string;
  ifscCode: string;
};

export default function StudentProfilePage() {
  const t = useT();
  const { student, loading, error, reload } = useStudentData();
  const [showIdModal, setShowIdModal] = useState(false);

  const [editing, setEditing] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [form, setForm] = useState<SelfEditForm>({
    mobileNumber: "",
    email: "",
    bloodGroup: "",
    birthPlace: "",
    apaarId: "",
    currentAddress: "",
    currentCity: "",
    currentDistrict: "",
    currentPincode: "",
    permanentAddress: "",
    permanentCity: "",
    permanentDistrict: "",
    permanentPincode: "",
    bankName: "",
    branchName: "",
    accountHolderName: "",
    accountNumber: "",
    ifscCode: "",
  });

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  if (loading) return <StudentLoading />;
  if (error || !student) return <StudentError message={error || t("studentPortal.loadError")} />;

  const startEdit = () => {
    setProfileMsg(null);
    setForm({
      mobileNumber: String(student.mobileNumber || ""),
      email: String(student.email || ""),
      bloodGroup: String(student.bloodGroup || ""),
      birthPlace: String(student.birthPlace || ""),
      apaarId: String(student.apaarId || ""),
      currentAddress: String(student.currentAddress || ""),
      currentCity: String(student.currentCity || ""),
      currentDistrict: String(student.currentDistrict || ""),
      currentPincode: String(student.currentPincode || ""),
      permanentAddress: String(student.permanentAddress || ""),
      permanentCity: String(student.permanentCity || ""),
      permanentDistrict: String(student.permanentDistrict || ""),
      permanentPincode: String(student.permanentPincode || ""),
      bankName: String(student.bankName || ""),
      branchName: String(student.branchName || ""),
      accountHolderName: String(student.accountHolderName || ""),
      accountNumber: String(student.accountNumber || ""),
      ifscCode: String(student.ifscCode || ""),
    });
    setEditing(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      const res = await fetch("/api/student-portal", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) {
        setProfileMsg({ type: "err", text: json.error || "માહિતી સાચવી શકાઈ નથી" });
      } else {
        setProfileMsg({
          type: "ok",
          text: "તમારી સંપર્ક, સરનામા અને બેંકની વિગતો સફળતાપૂર્વક અપડેટ થઈ ગઈ છે.",
        });
        setEditing(false);
        reload();
      }
    } catch {
      setProfileMsg({ type: "err", text: "નેટવર્ક ખામી: વિગતો અપડેટ થઈ શકી નથી" });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (newPassword.length < 6) {
      setPwMsg({ type: "err", text: "નવો પાસવર્ડ ઓછામાં ઓછા ૬ અક્ષર/અંકનો હોવો જોઈએ." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMsg({ type: "err", text: "નવો પાસવર્ડ અને કન્ફર્મ પાસવર્ડ સરખા નથી." });
      return;
    }
    setSavingPw(true);
    try {
      const res = await fetch("/api/account/password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPwMsg({ type: "err", text: json.error || "પાસવર્ડ બદલી શકાયો નથી" });
      } else {
        setPwMsg({
          type: "ok",
          text: "તમારો લોગિન પાસવર્ડ સફળતાપૂર્વક બદલાઈ ગયો છે.",
        });
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      }
    } catch {
      setPwMsg({ type: "err", text: "નેટવર્ક ખામી: પાસવર્ડ બદલી શકાયો નથી" });
    } finally {
      setSavingPw(false);
    }
  };

  const fullNameEn = studentFullNameEn(student);
  const fullNameGu = studentFullNameGu(student);
  const initials = (student.firstName?.[0] || "S") + (student.surname?.[0] || "T");

  return (
    <div className="space-y-6 max-w-5xl pb-10">
      <StudentPageHeader
        icon={User}
        title={t("studentNav.myProfile")}
        subtitle={t("studentPortal.profileSubtitle") || "Official Student Profile & Academic Record"}
        backHref="/student"
        backLabel="Back to Dashboard"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => (editing ? setEditing(false) : startEdit())}
              className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-white px-4 py-2.5 text-xs font-bold text-teal-800 shadow-xs transition hover:bg-teal-50 sm:text-sm"
            >
              {editing ? <X className="h-4 w-4" /> : <Edit3 className="h-4 w-4" />}
              <span>{editing ? "રદ કરો / Cancel" : "વિગતો સુધારો / Edit Details"}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowIdModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-b from-[#f4d78a] to-[#e0b44a] px-4 py-2.5 text-xs font-bold text-[#3a2a08] shadow-sm transition hover:brightness-105 active:scale-95 sm:text-sm"
            >
              <IdCard className="h-4 w-4" />
              <span>Digital ID Card</span>
            </button>
          </div>
        }
      />

      {profileMsg && (
        <div
          className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold ${
            profileMsg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {profileMsg.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{profileMsg.text}</span>
        </div>
      )}

      <section className="student-subhero">
        <div className="relative z-10 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4 sm:gap-5">
            <div className="student-hero-avatar-ring !h-20 !w-20 text-2xl">
              {student.photoPath ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={student.photoPath as string}
                  alt={fullNameEn}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="student-subhero-kicker">Student Profile</span>
                {student.admissionStatus && (
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                    {student.admissionStatus === "verified" ? "Verified" : student.admissionStatus}
                  </span>
                )}
              </div>
              <h2 className="mt-1.5 text-xl font-extrabold tracking-tight sm:text-2xl">{fullNameEn}</h2>
              {fullNameGu && fullNameGu !== fullNameEn && (
                <p className="text-xs font-semibold text-teal-100/90 sm:text-sm">{fullNameGu}</p>
              )}
              <p className="mt-1 text-xs text-teal-100/80">
                Class {student.standard || "—"}-{student.section || "—"} • Roll: {student.rollNumber || "—"} • GR: {student.grNumber || "—"}
              </p>
            </div>
          </div>

          <div className="student-hero-aside !gap-2 sm:max-w-[220px]">
            <div className="student-hero-chip">
              <span>{t("studentPortal.category")}</span>
              <strong>{String(student.category || "General")}</strong>
            </div>
            <div className="student-hero-chip">
              <span>{t("studentPortal.bloodGroup")}</span>
              <strong>{(student.bloodGroup as string) || "—"}</strong>
            </div>
          </div>
        </div>
      </section>

      {/* 1. Personal Information */}
      <StudentSection
        title={t("studentPortal.personalInfo")}
        description={t("studentPortal.personalInfoDesc") || "Official identity details registered with school board"}
        icon={User}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <StudentField
            label="Full Name (English)"
            value={fullNameEn}
            copyable
          />
          <StudentField
            label="Full Name (Gujarati / માતૃભાષા)"
            value={fullNameGu || "—"}
            copyable
          />
          <StudentField
            label={t("studentPortal.aadhaarName")}
            value={student.aadhaarName as string}
          />
          <StudentField
            label={t("studentPortal.dob")}
            value={student.dateOfBirth as string}
            icon={Calendar}
          />
          <StudentField label={t("studentPortal.gender")} value={student.gender as string} />
          <StudentField
            label={t("studentPortal.bloodGroup")}
            value={student.bloodGroup as string}
          />
          <StudentField
            label={t("studentPortal.aadhaar")}
            value={student.aadhaarNumber as string}
            copyable
            icon={Fingerprint}
          />
          <StudentField
            label={t("studentPortal.mobile")}
            value={student.mobileNumber as string}
            copyable
            icon={Phone}
          />
          <StudentField label={t("studentPortal.category")} value={student.category as string} />
          <StudentField label="Caste / Sub-caste" value={student.caste as string} />
          <StudentField label="Religion" value={student.religion as string} />
          <StudentField label="Ration Card Number" value={student.rationCardNumber as string} copyable />
        </div>
      </StudentSection>

      {/* 2. Academic & Enrollment Details */}
      <StudentSection
        title={t("studentPortal.academicInfo")}
        description={t("studentPortal.academicInfoDesc") || "Current class enrollment and institutional records"}
        icon={GraduationCap}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <StudentField
            label={t("studentPortal.class")}
            value={`${student.standard || "—"} - ${student.section || "—"}`}
          />
          <StudentField
            label={t("studentPortal.rollNumber")}
            value={student.rollNumber as string}
            copyable
          />
          <StudentField
            label={t("studentPortal.grNumber")}
            value={student.grNumber as string}
            copyable
          />
          <StudentField
            label="Child UID / Student ID"
            value={student.childUid as string}
            copyable
          />
          <StudentField
            label="APAAR ID (One Nation One Student ID)"
            value={student.apaarId as string}
            copyable
          />
          <StudentField
            label={t("fields.financialYear")}
            value={student.financialYear as string}
          />
          <StudentField
            label={t("fields.course")}
            value={String(student.courseName || "General Curriculum")}
          />
          <StudentField
            label={t("studentPortal.institution")}
            value={student.school?.name || (student.institutionName as string)}
            fullWidth
            icon={Building2}
          />
        </div>
      </StudentSection>

      {/* 3. Parents & Guardians Information */}
      <StudentSection
        title="Parents & Guardians Details"
        description="Parental bio-data and family income records"
        icon={Users}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <StudentField
            label={t("studentPortal.father")}
            value={student.fatherName as string}
          />
          <StudentField
            label="Father Name (Gujarati)"
            value={student.fatherNameGu as string}
          />
          <StudentField
            label={t("studentPortal.mother")}
            value={student.motherName as string}
          />
          <StudentField
            label="Mother Name (Gujarati)"
            value={student.motherNameGu as string}
          />
          <StudentField
            label="Father Aadhaar Number"
            value={student.fatherAadhaarNumber as string}
            copyable
          />
          <StudentField
            label="Mother Aadhaar Number"
            value={student.motherAadhaarNumber as string}
            copyable
          />
          <StudentField
            label="Parent / Guardian Occupation"
            value={student.parentOccupation as string}
          />
          <StudentField
            label="Annual Family Income"
            value={
              <span className="inline-flex items-center gap-1 font-bold text-slate-900">
                <IndianRupee className="h-4 w-4 text-emerald-600" />
                {Number(student.annualFamilyIncome || 0).toLocaleString("en-IN")}
              </span>
            }
          />
        </div>
      </StudentSection>

      {/* 4. Contact & Address (View or Self-Edit) */}
      <StudentSection
        title={t("studentPortal.contactAddress") || "Contact & Residential Address"}
        description="મોબાઈલ, ઈમેલ, બ્લડ ગ્રુપ, APAAR ID, સરનામું અને બેંક ખાતાની વિગત વિદ્યાર્થી પોતે સુધારી શકે છે"
        icon={MapPin}
        action={
          !editing ? (
            <button
              type="button"
              onClick={startEdit}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700"
            >
              <Edit3 className="h-3.5 w-3.5" />
              વિગતો અપડેટ કરો
            </button>
          ) : null
        }
      >
        {editing ? (
          <form onSubmit={handleSaveProfile} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  મોબાઈલ નંબર (10 અંક)
                </label>
                <input
                  type="tel"
                  maxLength={10}
                  value={form.mobileNumber}
                  onChange={(e) => setForm({ ...form, mobileNumber: e.target.value })}
                  placeholder="9876543210"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">ઈમેલ (વૈકલ્પિક)</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="student@example.com"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">બ્લડ ગ્રુપ</label>
                <select
                  value={form.bloodGroup}
                  onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                >
                  <option value="">પસંદ કરો</option>
                  {["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"].map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">જન્મ સ્થળ</label>
                <input
                  type="text"
                  value={form.birthPlace}
                  onChange={(e) => setForm({ ...form, birthPlace: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">APAAR ID</label>
                <input
                  type="text"
                  value={form.apaarId}
                  onChange={(e) => setForm({ ...form, apaarId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-teal-800">
                વર્તમાન અને કાયમી સરનામું
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1 block text-xs font-bold text-slate-700">હાલનું સરનામું</label>
                  <input
                    type="text"
                    value={form.currentAddress}
                    onChange={(e) => setForm({ ...form, currentAddress: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">ગામ / શહેર</label>
                  <input
                    type="text"
                    value={form.currentCity}
                    onChange={(e) => setForm({ ...form, currentCity: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">જિલ્લો</label>
                  <input
                    type="text"
                    value={form.currentDistrict}
                    onChange={(e) => setForm({ ...form, currentDistrict: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">પિનકોડ</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={form.currentPincode}
                    onChange={(e) => setForm({ ...form, currentPincode: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1 block text-xs font-bold text-slate-700">કાયમી સરનામું</label>
                  <input
                    type="text"
                    value={form.permanentAddress}
                    onChange={(e) => setForm({ ...form, permanentAddress: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-teal-800">
                બેંક અને DBT ખાતાની વિગત
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">બેંકનું નામ</label>
                  <input
                    type="text"
                    value={form.bankName}
                    onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">શાખા (Branch)</label>
                  <input
                    type="text"
                    value={form.branchName}
                    onChange={(e) => setForm({ ...form, branchName: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">ખાતાધારકનું નામ</label>
                  <input
                    type="text"
                    value={form.accountHolderName}
                    onChange={(e) => setForm({ ...form, accountHolderName: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">ખાતા નંબર</label>
                  <input
                    type="text"
                    value={form.accountNumber}
                    onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">IFSC કોડ</label>
                  <input
                    type="text"
                    value={form.ifscCode}
                    onChange={(e) => setForm({ ...form, ifscCode: e.target.value.toUpperCase() })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm uppercase outline-none focus:border-teal-500"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                રદ કરો / Cancel
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-teal-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {savingProfile ? "સાચવી રહ્યા છીએ..." : "ફેરફાર સાચવો / Save Changes"}
              </button>
            </div>
          </form>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <StudentField
              label={t("studentPortal.email")}
              value={student.email as string}
              icon={Mail}
              copyable
            />
            <StudentField
              label={t("studentPortal.mobile")}
              value={student.mobileNumber as string}
              icon={Phone}
              copyable
            />
            <StudentField
              label={t("studentPortal.address")}
              value={student.currentAddress as string}
              fullWidth
              icon={MapPin}
            />
            <StudentField
              label={t("studentPortal.cityDistrict")}
              value={
                `${student.currentCity || ""}, ${student.currentDistrict || ""}${
                  student.currentPincode ? ` - ${student.currentPincode}` : ""
                }`.replace(/^, |, $/g, "") || "—"
              }
            />
            <StudentField
              label="કાયમી સરનામું / Permanent Address"
              value={student.permanentAddress as string}
            />
          </div>
        )}
      </StudentSection>

      {/* 5. Bank & DBT Details */}
      {!editing && (
        <StudentSection
          title="બેંક અને DBT ખાતાની વિગત / Bank Details"
          description="શિષ્યવૃત્તિ જમા થવા માટે નોંધાયેલ બેંક ખાતું"
          icon={Landmark}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <StudentField label="બેંકનું નામ / Bank Name" value={student.bankName as string} />
            <StudentField label="શાખા / Branch" value={student.branchName as string} />
            <StudentField
              label="ખાતાધારકનું નામ / Account Holder"
              value={student.accountHolderName as string}
            />
            <StudentField
              label="ખાતા નંબર / Account Number"
              value={student.accountNumber as string}
              copyable
            />
            <StudentField label="IFSC Code" value={student.ifscCode as string} copyable />
            <StudentField label="APAAR ID" value={student.apaarId as string} copyable />
          </div>
        </StudentSection>
      )}

      {/* 6. Security & Password Change */}
      <StudentSection
        title="લોગિન સુરક્ષા અને પાસવર્ડ બદલો / Change Password"
        description="તમારા GR એકાઉન્ટનો પાસવર્ડ અહીંથી બદલી શકો છો (ઓછામાં ઓછા ૬ અક્ષર/અંક)"
        icon={KeyRound}
      >
        {pwMsg && (
          <div
            className={`mb-4 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
              pwMsg.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {pwMsg.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{pwMsg.text}</span>
          </div>
        )}
        <form onSubmit={handlePasswordChange} className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">હાલનો પાસવર્ડ / પિન</label>
            <div className="relative">
              <input
                type={showPw ? "text" : "password"}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="હાલનો પાસવર્ડ"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 pr-9 text-sm outline-none focus:border-teal-500"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                aria-label="Toggle password"
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">નવો પાસવર્ડ</label>
            <input
              type={showPw ? "text" : "password"}
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="ઓછામાં ઓછા ૬ અક્ષર"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">કન્ફર્મ પાસવર્ડ</label>
            <input
              type={showPw ? "text" : "password"}
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="ફરીથી લખો"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={savingPw}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {savingPw ? "બદલાઈ રહ્યો છે..." : "પાસવર્ડ અપડેટ કરો / Update Password"}
            </button>
          </div>
        </form>
      </StudentSection>

      {/* Digital ID Card Modal */}
      <StudentDigitalIdModal
        student={student}
        isOpen={showIdModal}
        onClose={() => setShowIdModal(false)}
      />
    </div>
  );
}
