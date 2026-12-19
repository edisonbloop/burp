import type { Metadata } from "next";
import Link from "next/link";
import { isAdminSession } from "@/lib/admin-session";
import { adminGetAwards } from "@/lib/awards-actions";
import RevealClient from "@/components/awards/RevealClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "The BURP Awards 2026",
  robots: { index: false, follow: false },
};

export default async function RevealPage() {
  if (!(await isAdminSession())) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div>
          <p className="text-stone-mid mb-4">The awards reveal is for admins.</p>
          <Link href="/admin" className="underline text-ink">Sign in to admin</Link>
        </div>
      </div>
    );
  }

  const awards = await adminGetAwards();
  return <RevealClient results={awards.results} voterCount={awards.voterCount} />;
}
