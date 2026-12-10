import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { parseStudentResultToken } from "@/lib/results/student-result-token";
import { loadStudentResultViewByToken } from "@/lib/results/load-student-result-view";
import { StudentPublicResultView } from "@/components/results/student-public-result-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Student Result · પરિણામ",
  robots: { index: false, follow: false },
};

export default async function StudentPublicResultPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const parsed = token ? await parseStudentResultToken(token) : null;
  const data = parsed ? await loadStudentResultViewByToken(parsed) : null;

  if (!data) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-3xl border border-rose-200 bg-white p-7 text-center shadow-lg">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 border border-rose-200">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h1 className="text-lg font-extrabold text-slate-900">
            Result Link Invalid or Unavailable
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            આ પરિણામ લિંક અમાન્ય છે અથવા પરિણામ હજુ પ્રકાશિત થયું નથી. કૃપા કરીને એપમાંથી ફરી પ્રયાસ કરો અથવા શાળા કચેરીનો સંપર્ક કરો.
          </p>
        </div>
      </div>
    );
  }

  return <StudentPublicResultView data={data} />;
}
