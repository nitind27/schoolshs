"use client";

import { Printer, X } from "lucide-react";
import { createPortal } from "react-dom";

export type GovEnrollmentRow = {
  standard: string;
  classCount: number;
  boys: number;
  girls: number;
  other: number;
  total: number;
  gen: number;
  obc: number;
  sc: number;
  st: number;
  otherCat: number;
  todayPresent: number;
  todayPercent: number;
  penReady: number;
  penPercent: number;
};

export type GovCommandData = {
  academicYear: string;
  todayIso: string;
  schoolIdentity: {
    name: string;
    rawName: string;
    code: string;
    udiseCode: string;
    district: string;
    taluka: string;
    city: string;
    schoolType: string;
    boardAffiliation: string;
    principalName: string;
    tagline: string;
    mobileAppTeachersActive: number;
    totalActiveTeachers: number;
    todayHoliday: { id: string; date: string; name: string; nameGu: string | null; type: string } | null;
  };
  todayAttendance: {
    enrolledTotal: number;
    presentTotal: number;
    presentBoys: number;
    presentGirls: number;
    absentTotal: number;
    presentPercent: number;
    totalClasses: number;
    markedClassesCount: number;
    pendingClassesCount: number;
    pendingClassList: Array<{
      id: string;
      name: string;
      standard: string;
      section: string;
      enrolled: number;
      teacherName: string;
    }>;
  };
  udiseCompliance: {
    total: number;
    withPen: number;
    missingPen: number;
    withApaar: number;
    missingApaar: number;
    withChildUid: number;
    missingChildUid: number;
    withAadhaar: number;
    withBank: number;
    missingBank: number;
    withPhoto: number;
    missingPhoto: number;
    overallReadinessPct: number;
  };
  enrollmentMatrix: GovEnrollmentRow[];
  academicsSummary: {
    totalExams: number;
    publishedExams: number;
    reportCardsCount: number;
    passed: number;
    failed: number;
    passPercent: number;
    avgPercent: number;
    exams: Array<{
      examId: string;
      classId: string | null;
      name: string;
      standard: string;
      section: string;
      isPublished: boolean;
      marksCount: number;
    }>;
    board: {
      std10Total: number;
      std10SeatReady: number;
      std10GsebFetched: number;
      std12Total: number;
      std12SeatReady: number;
      std12GsebFetched: number;
    };
  };
  governanceFeed: {
    grCount: number;
    lcDraftCount: number;
    upcomingHolidays: Array<{ id: string; date: string; name: string; nameGu: string | null; type: string }>;
    accounting: {
      vouchersTotal: number;
      vouchersPending: number;
      vouchersVerified: number;
    };
    recentChanges: Array<{
      id: string;
      createdAt: string;
      actorName: string;
      actorRole: string;
      kind: string;
      action: string;
      targetLabel: string;
      summary: string;
    }>;
  };
};

function InspectionPaperContent({
  data,
  staffTotal,
  staffPresent,
  principalName,
  inspectionNote,
}: {
  data: GovCommandData;
  staffTotal: number;
  staffPresent: number;
  principalName?: string;
  inspectionNote?: string;
}) {
  const totals = data.enrollmentMatrix.reduce(
    (acc, r) => ({
      classCount: acc.classCount + r.classCount,
      boys: acc.boys + r.boys,
      girls: acc.girls + r.girls,
      total: acc.total + r.total,
      gen: acc.gen + r.gen,
      obc: acc.obc + r.obc,
      sc: acc.sc + r.sc,
      st: acc.st + r.st,
      todayPresent: acc.todayPresent + r.todayPresent,
      penReady: acc.penReady + r.penReady,
    }),
    { classCount: 0, boys: 0, girls: 0, total: 0, gen: 0, obc: 0, sc: 0, st: 0, todayPresent: 0, penReady: 0 },
  );

  const resolvedPrincipal =
    (principalName !== undefined ? principalName : data.schoolIdentity.principalName) || "-";

  return (
    <div
      style={{
        border: "2px solid #0f294a",
        padding: "10mm 11mm",
        fontFamily: "var(--font-noto-gujarati), Arial, sans-serif",
        color: "#0f172a",
        background: "#ffffff",
      }}
    >
      <div
        style={{
          borderTop: "4px solid #f97316",
          borderBottom: "2px solid #0f294a",
          paddingBottom: "6px",
          marginBottom: "10px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
        }}
      >
        <div>
          <div style={{ fontSize: "10px", fontWeight: 700, color: "#0f766e" }}>
            શાળા નિરીક્ષણ દૈનિક અહેવાલ • SCHOOL INSPECTION SUMMARY PATRAK
          </div>
          <h1 style={{ fontSize: "17px", fontWeight: 900, margin: "2px 0 0", color: "#0f294a" }}>
            {data.schoolIdentity.name}
          </h1>
          <div style={{ fontSize: "10.5px", color: "#334155", marginTop: "2px" }}>
            UDISE Code: <b>{data.schoolIdentity.udiseCode || "-"}</b> •{" "}
            {[data.schoolIdentity.taluka, data.schoolIdentity.district].filter(Boolean).join(", ")} •{" "}
            Academic Year: <b>{data.academicYear}</b>
          </div>
        </div>
        <div style={{ textAlign: "right", fontSize: "10.5px" }}>
          <div>તારીખ / Date: <b>{data.todayIso}</b></div>
          <div>આચાર્ય / Principal: <b>{resolvedPrincipal}</b></div>
        </div>
      </div>

      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "10px", marginBottom: "10px" }}>
        <tbody>
          <tr>
            <td style={{ border: "1px solid #475569", padding: "5px 7px", background: "#f8fafc" }}>
              <b>કુલ નોંધાયેલ વિદ્યાર્થી (Enrolled):</b> {totals.total} (કુમાર {totals.boys} / કન્યા {totals.girls})
            </td>
            <td style={{ border: "1px solid #475569", padding: "5px 7px", background: "#f0fdf4" }}>
              <b>આજની હાજરી (Present Today):</b> {data.todayAttendance.presentTotal} ({data.todayAttendance.presentPercent}%)
            </td>
            <td style={{ border: "1px solid #475569", padding: "5px 7px", background: "#f8fafc" }}>
              <b>સ્ટાફ (Active Staff):</b> {staffTotal} (Marked: {staffPresent})
            </td>
            <td style={{ border: "1px solid #475569", padding: "5px 7px", background: "#f8fafc" }}>
              <b>UDISE+ Readiness:</b> {data.udiseCompliance.overallReadinessPct}%
            </td>
          </tr>
        </tbody>
      </table>

      <div style={{ fontSize: "11px", fontWeight: 800, marginBottom: "4px", color: "#0f294a" }}>
        ધોરણ મુજબ સંખ્યા, કેટેગરી અને હાજરી પત્રક (Standard-Wise Enrollment &amp; Category Register)
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "10px", marginBottom: "10px" }}>
        <thead>
          <tr style={{ background: "#0f294a", color: "#fff" }}>
            <th style={{ border: "1px solid #0f294a", padding: "4px 6px", textAlign: "left" }}>ધોરણ / Std</th>
            <th style={{ border: "1px solid #0f294a", padding: "4px 5px", textAlign: "right" }}>વર્ગ</th>
            <th style={{ border: "1px solid #0f294a", padding: "4px 5px", textAlign: "right" }}>કુમાર</th>
            <th style={{ border: "1px solid #0f294a", padding: "4px 5px", textAlign: "right" }}>કન્યા</th>
            <th style={{ border: "1px solid #0f294a", padding: "4px 5px", textAlign: "right" }}>કુલ</th>
            <th style={{ border: "1px solid #0f294a", padding: "4px 5px", textAlign: "right" }}>GEN</th>
            <th style={{ border: "1px solid #0f294a", padding: "4px 5px", textAlign: "right" }}>OBC</th>
            <th style={{ border: "1px solid #0f294a", padding: "4px 5px", textAlign: "right" }}>SC</th>
            <th style={{ border: "1px solid #0f294a", padding: "4px 5px", textAlign: "right" }}>ST</th>
            <th style={{ border: "1px solid #0f294a", padding: "4px 5px", textAlign: "right" }}>આજની હાજરી</th>
            <th style={{ border: "1px solid #0f294a", padding: "4px 5px", textAlign: "right" }}>PEN</th>
          </tr>
        </thead>
        <tbody>
          {data.enrollmentMatrix.map((row) => (
            <tr key={row.standard}>
              <td style={{ border: "1px solid #94a3b8", padding: "4px 6px", fontWeight: 700 }}>ધોરણ {row.standard}</td>
              <td style={{ border: "1px solid #94a3b8", padding: "4px 5px", textAlign: "right" }}>{row.classCount}</td>
              <td style={{ border: "1px solid #94a3b8", padding: "4px 5px", textAlign: "right" }}>{row.boys}</td>
              <td style={{ border: "1px solid #94a3b8", padding: "4px 5px", textAlign: "right" }}>{row.girls}</td>
              <td style={{ border: "1px solid #94a3b8", padding: "4px 5px", textAlign: "right", fontWeight: 700 }}>{row.total}</td>
              <td style={{ border: "1px solid #94a3b8", padding: "4px 5px", textAlign: "right" }}>{row.gen}</td>
              <td style={{ border: "1px solid #94a3b8", padding: "4px 5px", textAlign: "right" }}>{row.obc}</td>
              <td style={{ border: "1px solid #94a3b8", padding: "4px 5px", textAlign: "right" }}>{row.sc}</td>
              <td style={{ border: "1px solid #94a3b8", padding: "4px 5px", textAlign: "right" }}>{row.st}</td>
              <td style={{ border: "1px solid #94a3b8", padding: "4px 5px", textAlign: "right" }}>
                {row.todayPresent} ({row.todayPercent}%)
              </td>
              <td style={{ border: "1px solid #94a3b8", padding: "4px 5px", textAlign: "right" }}>{row.penReady}</td>
            </tr>
          ))}
          <tr style={{ background: "#f1f5f9", fontWeight: 900 }}>
            <td style={{ border: "1px solid #475569", padding: "4px 6px" }}>કુલ સરવાળો (Total)</td>
            <td style={{ border: "1px solid #475569", padding: "4px 5px", textAlign: "right" }}>{totals.classCount}</td>
            <td style={{ border: "1px solid #475569", padding: "4px 5px", textAlign: "right" }}>{totals.boys}</td>
            <td style={{ border: "1px solid #475569", padding: "4px 5px", textAlign: "right" }}>{totals.girls}</td>
            <td style={{ border: "1px solid #475569", padding: "4px 5px", textAlign: "right" }}>{totals.total}</td>
            <td style={{ border: "1px solid #475569", padding: "4px 5px", textAlign: "right" }}>{totals.gen}</td>
            <td style={{ border: "1px solid #475569", padding: "4px 5px", textAlign: "right" }}>{totals.obc}</td>
            <td style={{ border: "1px solid #475569", padding: "4px 5px", textAlign: "right" }}>{totals.sc}</td>
            <td style={{ border: "1px solid #475569", padding: "4px 5px", textAlign: "right" }}>{totals.st}</td>
            <td style={{ border: "1px solid #475569", padding: "4px 5px", textAlign: "right" }}>
              {totals.todayPresent} ({totals.total > 0 ? Math.round((totals.todayPresent / totals.total) * 1000) / 10 : 0}%)
            </td>
            <td style={{ border: "1px solid #475569", padding: "4px 5px", textAlign: "right" }}>{totals.penReady}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "10px", marginBottom: inspectionNote?.trim() ? "10px" : "18px" }}>
        <div style={{ border: "1px solid #94a3b8", padding: "6px 8px" }}>
          <b>UDISE+ &amp; Digital Compliance:</b> PEN: {data.udiseCompliance.withPen}/{data.udiseCompliance.total} •{" "}
          APAAR: {data.udiseCompliance.withApaar}/{data.udiseCompliance.total} •{" "}
          UID: {data.udiseCompliance.withChildUid}/{data.udiseCompliance.total} •{" "}
          Bank: {data.udiseCompliance.withBank}/{data.udiseCompliance.total} •{" "}
          Photo: {data.udiseCompliance.withPhoto}/{data.udiseCompliance.total}
        </div>
        <div style={{ border: "1px solid #94a3b8", padding: "6px 8px" }}>
          <b>Registers &amp; Academic Records:</b> GR Entries: {data.governanceFeed.grCount} •{" "}
          LC Drafts: {data.governanceFeed.lcDraftCount} •{" "}
          Exams Published: {data.academicsSummary.publishedExams}/{data.academicsSummary.totalExams} •{" "}
          Vouchers: {data.governanceFeed.accounting.vouchersVerified}/{data.governanceFeed.accounting.vouchersTotal}
        </div>
      </div>

      {inspectionNote?.trim() && (
        <div style={{ border: "1px solid #94a3b8", padding: "6px 8px", fontSize: "10px", marginBottom: "18px", background: "#fffbeb" }}>
          <b>વિશેષ નોંધ (Inspection Remarks):</b> {inspectionNote}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px", paddingTop: "14px" }}>
        <div>ક્લાર્કની સહી (Clerk Signature)</div>
        <div>નિરીક્ષક અધિકારીની સહી (Inspecting Officer)</div>
        <div>આચાર્યની સહી અને સિક્કો ({resolvedPrincipal})</div>
      </div>
    </div>
  );
}

export function GovInspectionPrintReport({
  data,
  staffTotal,
  staffPresent,
  principalName,
  inspectionNote,
}: {
  data: GovCommandData | null;
  staffTotal: number;
  staffPresent: number;
  principalName?: string;
  inspectionNote?: string;
}) {
  if (!data) return null;

  return (
    <div className="gov-inspection-print-sheet">
      <InspectionPaperContent
        data={data}
        staffTotal={staffTotal}
        staffPresent={staffPresent}
        principalName={principalName}
        inspectionNote={inspectionNote}
      />
    </div>
  );
}

export function GovInspectionPreviewModal({
  open,
  onClose,
  onPrint,
  data,
  staffTotal,
  staffPresent,
  principalName,
  onPrincipalNameChange,
  inspectionNote,
  onInspectionNoteChange,
}: {
  open: boolean;
  onClose: () => void;
  onPrint: () => void;
  data: GovCommandData | null;
  staffTotal: number;
  staffPresent: number;
  principalName: string;
  onPrincipalNameChange: (val: string) => void;
  inspectionNote: string;
  onInspectionNoteChange: (val: string) => void;
}) {
  if (!open || !data || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-5 print:hidden"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92dvh] rounded-2xl bg-white shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="px-5 py-3.5 bg-[#0f294a] text-white flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-sm sm:text-base font-black">
              શાળા નિરીક્ષણ પત્રક પ્રિવ્યૂ • DEO Inspection Report Preview
            </h3>
            <p className="text-[11px] text-slate-300">
              પ્રિન્ટ કાઢતા પહેલાં આચાર્યનું નામ કે વિશેષ નોંધ સુધારી શકો છો
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Editable Controls */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 grid sm:grid-cols-2 gap-3 shrink-0">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              આચાર્યનું નામ / Principal Name
            </label>
            <input
              type="text"
              value={principalName}
              onChange={(e) => onPrincipalNameChange(e.target.value)}
              placeholder={data.schoolIdentity.principalName || "આચાર્યનું નામ લખો..."}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0f294a]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              વિશેષ નોંધ / Inspection Remarks (વૈકલ્પિક)
            </label>
            <input
              type="text"
              value={inspectionNote}
              onChange={(e) => onInspectionNoteChange(e.target.value)}
              placeholder="ઉદા. તાલુકા નિરીક્ષણ અહેવાલ..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0f294a]"
            />
          </div>
        </div>

        {/* Scrollable Live A4 Preview Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-200/70">
          <div className="mx-auto max-w-[210mm] shadow-lg overflow-x-auto bg-white">
            <InspectionPaperContent
              data={data}
              staffTotal={staffTotal}
              staffPresent={staffPresent}
              principalName={principalName || data.schoolIdentity.principalName}
              inspectionNote={inspectionNote}
            />
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700"
          >
            બંધ કરો / Close
          </button>
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f294a] hover:bg-slate-800 text-white px-5 py-2 text-xs font-bold shadow-sm"
          >
            <Printer className="h-4 w-4" />
            પ્રિન્ટ / PDF સેવ કરો
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
