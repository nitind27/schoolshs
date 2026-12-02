import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { loadVerifiedResultByToken } from "@/lib/results/load-verified-result";
import { VerifiedResultView } from "@/components/results/verified-result-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Result Verification · Digital Check",
  robots: { index: false, follow: false },
};

export default async function VerifyResultPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const decoded = decodeURIComponent(token || "").trim();
  const data = decoded ? await loadVerifiedResultByToken(decoded) : null;

  if (!data) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-3xl border border-rose-200 bg-white p-7 text-center shadow-lg">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 border border-rose-200">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h1 className="text-lg font-extrabold text-slate-900">
            Invalid or Unverified Result QR
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            આ QR કોડ અમાન્ય છે અથવા પરિણામ રેકોર્ડ ઉપલબ્ધ નથી. કૃપા કરીને શાળા કચેરીનો સંપર્ક કરો.
          </p>
          <p className="mt-2 text-xs text-slate-400">
            The verification signature did not match an active school examination record.
          </p>
        </div>
      </div>
    );
  }

  return <VerifiedResultView data={data} />;
}
