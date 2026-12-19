"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Confetti, { type ConfettiHandle } from "@/components/birthday/Confetti";
import { AWARD_BY_SLUG, type AwardResult } from "@/types/awards";
import Initials from "./Initials";

const accent = { fontFamily: "var(--font-accent)" };
const display = { fontFamily: "var(--font-display)" };
const NAVY = "#14233A";
const GOLDS = ["#D9B978", "#B8924A", "#E8C9A0", "#F5E9D2", "#FBF8F1", "#8E6F33"];

type Phase = "award" | "drumroll" | "winner";
type Step = { kind: "title" } | { kind: "award"; i: number; phase: Phase } | { kind: "end" };

/**
 * Full-screen awards reveal for the projector. Space / → steps forward:
 * award card → "and the award goes to…" → winner (with confetti). ← steps back.
 */
export default function RevealClient({ results, voterCount }: { results: AwardResult[]; voterCount: number }) {
  const steps = useMemo<Step[]>(
    () => [
      { kind: "title" },
      ...results.flatMap((_, i) => (["award", "drumroll", "winner"] as Phase[]).map((phase) => ({ kind: "award" as const, i, phase }))),
      { kind: "end" },
    ],
    [results]
  );
  const [at, setAt] = useState(0);
  const confetti = useRef<ConfettiHandle>(null);
  const step = steps[at];

  const next = useCallback(() => setAt((a) => Math.min(a + 1, steps.length - 1)), [steps.length]);
  const back = useCallback(() => setAt((a) => Math.max(a - 1, 0)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowRight", " ", "Enter", "PageDown"].includes(e.key)) {
        e.preventDefault();
        next();
      } else if (["ArrowLeft", "PageUp", "Backspace"].includes(e.key)) {
        e.preventDefault();
        back();
      } else if (e.key === "f") {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, back]);

  useEffect(() => {
    if (step.kind === "award" && step.phase === "winner") {
      confetti.current?.burst({ y: window.innerHeight * 0.45, count: 220, power: 16 });
      setTimeout(() => confetti.current?.rain(2500), 300);
    }
    if (step.kind === "end") confetti.current?.rain(5000);
  }, [step]);

  const awardIndex = step.kind === "award" ? step.i : null;

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden text-vellum select-none cursor-pointer flex flex-col"
      style={{ background: NAVY }}
      onClick={next}
    >
      <div
        aria-hidden
        className="absolute inset-0 transition-opacity duration-700"
        style={{
          background:
            "radial-gradient(60% 55% at 50% 40%, rgba(217,185,120,0.28), transparent 70%), radial-gradient(40% 60% at 0% 100%, rgba(184,146,74,0.15), transparent 70%)",
          opacity: step.kind === "award" && step.phase === "winner" ? 1 : 0.55,
        }}
      />
      <Confetti ref={confetti} colors={GOLDS} />

      <div className="relative flex-1 flex items-center justify-center px-6 sm:px-16 py-16">
        <div key={at} className="w-full max-w-5xl text-center animate-[fadeUp_.6s_ease-out]">
          {step.kind === "title" && <TitleCard voterCount={voterCount} count={results.length} />}
          {step.kind === "award" && <AwardStep result={results[step.i]} number={step.i + 1} phase={step.phase} />}
          {step.kind === "end" && <EndCard />}
        </div>
      </div>

      <footer className="relative flex items-center justify-between px-6 pb-5 text-[10px] tracking-[0.3em] uppercase text-[#7f8ba0]" style={accent}>
        <span>The BURP Awards 2026</span>
        {awardIndex !== null && (
          <span className="hidden sm:flex gap-1.5" aria-hidden>
            {results.map((_, i) => (
              <span key={i} className={`h-1.5 w-1.5 rounded-full ${i < awardIndex ? "bg-gold" : i === awardIndex ? "bg-vellum" : "bg-[#33445f]"}`} />
            ))}
          </span>
        )}
        <span>Space / → next · ← back · F fullscreen</span>
      </footer>
    </div>
  );
}

function TitleCard({ voterCount, count }: { voterCount: number; count: number }) {
  return (
    <>
      <p className="text-xs sm:text-sm font-bold tracking-[0.5em] uppercase text-gold-soft mb-8" style={accent}>
        Berean Upper Room Platform · First Anniversary
      </p>
      <div className="text-7xl sm:text-8xl mb-6">🏆</div>
      <h1
        className="text-6xl sm:text-8xl lg:text-9xl font-semibold leading-none mb-8 bg-clip-text text-transparent animate-[award-shine_6s_linear_infinite]"
        style={{ ...display, backgroundImage: "linear-gradient(90deg,#B8924A,#F5E9D2,#D9B978,#F5E9D2,#B8924A)", backgroundSize: "200% 100%" }}
      >
        The BURP Awards
      </h1>
      <p className="text-xl sm:text-3xl italic text-[#d8d2c4]" style={display}>
        One Year. One Community. Growing Together in the Word.
      </p>
      <p className="mt-12 text-sm text-[#7f8ba0]">
        {count} awards · {voterCount} member{voterCount === 1 ? "" : "s"} voted
      </p>
    </>
  );
}

function AwardStep({ result, number, phase }: { result: AwardResult; number: number; phase: Phase }) {
  const award = AWARD_BY_SLUG.get(result.slug)!;
  const top = result.standings[0]?.votes ?? 0;
  const winners = top > 0 ? result.standings.filter((s) => s.votes === top) : [];

  if (phase === "award") {
    return (
      <>
        <p className="text-xs sm:text-sm font-bold tracking-[0.45em] uppercase text-gold-soft mb-6" style={accent}>
          Award {number}
        </p>
        <div className="text-7xl sm:text-8xl mb-6">{award.emoji}</div>
        <h2 className="text-5xl sm:text-7xl lg:text-8xl font-semibold leading-[1.02] mb-8" style={display}>
          {award.title}
        </h2>
        {award.blurb && <p className="text-lg sm:text-2xl text-[#c9cfd9] max-w-3xl mx-auto leading-relaxed">{award.blurb}</p>}
        {award.verse && (
          <p className="text-xl sm:text-2xl italic text-gold-soft mt-5" style={display}>
            {award.verse}
          </p>
        )}
      </>
    );
  }

  if (phase === "drumroll") {
    return (
      <>
        <p className="text-sm font-bold tracking-[0.45em] uppercase text-[#7f8ba0] mb-10" style={accent}>
          {award.title}
        </p>
        <p className="text-4xl sm:text-6xl lg:text-7xl italic text-gold-glow animate-[award-drumroll_1.1s_ease-in-out_infinite]" style={display}>
          And the award goes to…
        </p>
      </>
    );
  }

  if (winners.length === 0) {
    return (
      <>
        <p className="text-sm font-bold tracking-[0.45em] uppercase text-gold-soft mb-8" style={accent}>
          {award.title}
        </p>
        <p className="text-4xl sm:text-6xl italic" style={display}>No votes were cast for this one.</p>
      </>
    );
  }

  const reasons = winners.flatMap((w) => w.reasons).slice(0, 2);
  return (
    <>
      <p className="text-xs sm:text-sm font-bold tracking-[0.45em] uppercase text-gold-soft mb-8" style={accent}>
        {award.emoji} {award.title}
        {winners.length > 1 && " · Joint winners"}
      </p>
      <div className="flex flex-wrap items-start justify-center gap-x-14 gap-y-10">
        {winners.map((w) => (
          <div key={w.key}>
            <div className="flex justify-center gap-3 mb-6">
              {w.names.map((n) => (
                <span key={n} className="rounded-full p-1.5 bg-gradient-to-b from-gold-glow to-gold-deep shadow-[0_0_60px_rgba(217,185,120,0.45)]">
                  <Initials name={n} size="xl" />
                </span>
              ))}
            </div>
            <h2
              className="text-5xl sm:text-7xl lg:text-8xl font-semibold leading-[1.05] bg-clip-text text-transparent animate-[award-shine_5s_linear_infinite]"
              style={{ ...display, backgroundImage: "linear-gradient(90deg,#D9B978,#FBF8F1,#E8C9A0,#FBF8F1,#D9B978)", backgroundSize: "200% 100%" }}
            >
              {w.names.join(" & ")}
            </h2>
          </div>
        ))}
      </div>
      {reasons.length > 0 && (
        <div className="mt-12 space-y-3 max-w-3xl mx-auto">
          {reasons.map((r, i) => (
            <p key={i} className="text-lg sm:text-2xl italic text-[#c9cfd9]" style={display}>
              “{r}”
            </p>
          ))}
        </div>
      )}
    </>
  );
}

function EndCard() {
  return (
    <>
      <div className="text-7xl mb-8">🎉</div>
      <h2 className="text-5xl sm:text-7xl lg:text-8xl font-semibold leading-[1.05] mb-8" style={display}>
        Congratulations to every winner
      </h2>
      <p className="text-xl sm:text-3xl italic text-gold-soft" style={display}>
        …and to all of us. Here&rsquo;s to year two.
      </p>
    </>
  );
}
