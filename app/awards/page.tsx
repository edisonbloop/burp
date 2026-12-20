import type { Metadata } from "next";
import SiteNav from "@/components/SiteNav";
import BallotClient from "@/components/awards/BallotClient";

export const metadata: Metadata = {
  title: "The BURP Awards 2026",
  description: "Nominate and vote for the BURP Awards 2026, celebrating one year of the Berean Upper Room Platform.",
  robots: { index: false, follow: false },
};

const accent = { fontFamily: "var(--font-accent)" };
const display = { fontFamily: "var(--font-display)" };

export default function AwardsPage() {
  return (
    <div className="min-h-screen flex flex-col bg-vellum">
      <SiteNav />

      <section className="relative overflow-hidden text-vellum" style={{ background: "#14233A" }}>
        <div
          aria-hidden
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(50% 80% at 50% 0%, rgba(217,185,120,0.32), transparent 70%), radial-gradient(40% 70% at 100% 100%, rgba(184,146,74,0.18), transparent 70%)",
          }}
        />
        <div className="relative max-w-3xl mx-auto px-6 py-14 sm:py-20 text-center">
          <p className="text-[10px] font-bold tracking-[0.35em] uppercase text-gold-soft mb-5" style={accent}>
            First Anniversary · 2026
          </p>
          <div className="text-5xl mb-4" aria-hidden>
            🏆
          </div>
          <h1 className="text-5xl sm:text-7xl font-semibold leading-[1.02] mb-5" style={display}>
            The BURP Awards
          </h1>
          <p className="text-base sm:text-lg text-[#d8d2c4] max-w-lg mx-auto leading-relaxed italic" style={display}>
            One Year. One Community. Growing Together in the Word.
          </p>
          <p className="text-sm text-[#a9b3c2] max-w-md mx-auto mt-6 leading-relaxed">
            First, nominate who you think deserves each award. The most-nominated go on a shortlist, and then everyone votes.
            Your choices are private, and winners are revealed on the night.
          </p>
        </div>
      </section>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <BallotClient />
      </main>
    </div>
  );
}
