"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import { getWrapped } from "@/lib/wrapped-actions";
import Confetti, { type ConfettiHandle } from "@/components/birthday/Confetti";
import type { Wrapped, WrappedCommunity, WrappedMe } from "@/types/wrapped";

const display = { fontFamily: "var(--font-display)" };
const accent = { fontFamily: "var(--font-accent)" };
const fmt = (n: number) => n.toLocaleString("en-GB");
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

async function token() {
  const { data } = await getSupabaseBrowserClient().auth.getSession();
  return data.session?.access_token ?? null;
}

/** Counts up to `to` when the card appears. */
function CountUp({ to, ms = 1200 }: { to: number; ms?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setN(to));
      return () => cancelAnimationFrame(id);
    }
    const start = performance.now();
    let id = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      setN(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [to, ms]);
  return <>{fmt(n)}</>;
}

type Slide = { key: string; bg: string; dark?: boolean; body: ReactNode; celebrate?: boolean };

const BG = {
  navy: "radial-gradient(120% 80% at 50% 0%, #22385A 0%, #14233A 60%, #0C1626 100%)",
  gold: "radial-gradient(120% 90% at 50% 10%, #F3E3B5 0%, #E2C27A 55%, #C9A04F 100%)",
  plum: "radial-gradient(120% 90% at 20% 0%, #5B2E4F 0%, #3A1D35 60%, #241020 100%)",
  forest: "radial-gradient(120% 90% at 80% 0%, #2F5A45 0%, #1D3A2C 60%, #10241B 100%)",
  ember: "radial-gradient(120% 90% at 50% 100%, #E0793D 0%, #A2401F 55%, #5E2412 100%)",
  vellum: "radial-gradient(120% 90% at 50% 0%, #FFFDF6 0%, #F6EEDB 60%, #EADBB8 100%)",
};

function Kicker({ children }: { children: ReactNode }) {
  return (
    <p className="text-[11px] font-bold uppercase tracking-[0.3em] opacity-70 mb-6" style={accent}>
      {children}
    </p>
  );
}

function Big({ children }: { children: ReactNode }) {
  return (
    <p className="text-[5.5rem] sm:text-[7rem] font-bold leading-none tracking-tight mb-4" style={display}>
      {children}
    </p>
  );
}

function Line({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`text-xl sm:text-2xl leading-snug ${className}`} style={display}>{children}</p>;
}

function Small({ children }: { children: ReactNode }) {
  return <p className="mt-6 text-sm leading-relaxed opacity-75 max-w-xs mx-auto">{children}</p>;
}

function mySlides(me: WrappedMe): Slide[] {
  const s: Slide[] = [];
  s.push({
    key: "joined",
    bg: BG.navy,
    dark: true,
    body: me.joinedMonth ? (
      <>
        <Kicker>Where it started</Kicker>
        <Line>You joined BURP in</Line>
        <p className="text-6xl sm:text-7xl font-bold my-4 text-[#E2C27A]" style={display}>{me.joinedMonth}</p>
        <Small>And the table got a little fuller.</Small>
      </>
    ) : (
      <>
        <Kicker>Where it started</Kicker>
        <Line>You were here before 2026 even began.</Line>
        <Small>Thank you for staying at the table all year.</Small>
      </>
    ),
  });

  if (me.reflections === 0) {
    s.push({
      key: "quiet",
      bg: BG.plum,
      dark: true,
      body: (
        <>
          <Kicker>Your burps</Kicker>
          <Line>You haven&rsquo;t posted a reflection yet this year.</Line>
          <Small>That&rsquo;s okay — some feast quietly. But your Upper Room would love to hear what stirs you in 2027.</Small>
        </>
      ),
    });
    return s;
  }

  s.push({
    key: "burps",
    bg: BG.gold,
    body: (
      <>
        <Kicker>This year you burped</Kicker>
        <Big><CountUp to={me.reflections} /></Big>
        <Line>{me.reflections === 1 ? "time" : "times"}</Line>
        <Small>
          That&rsquo;s {plural(me.words, "word")} of honest reflection
          {me.words >= 500 ? ` — about ${fmt(Math.max(1, Math.round(me.words / 250)))} pages of a book.` : "."}
        </Small>
      </>
    ),
  });

  if (me.firstReflection) {
    const date = new Date(me.firstReflection.date).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
    s.push({
      key: "first",
      bg: BG.forest,
      dark: true,
      body: (
        <>
          <Kicker>Your first burp of 2026</Kicker>
          <p className="text-5xl sm:text-6xl font-bold mb-4" style={display}>{date}</p>
          {me.firstReflection.passage && <Line className="opacity-90">on {me.firstReflection.passage}</Line>}
          <Small>Remember what stirred you that day?</Small>
        </>
      ),
    });
  }

  if (me.topBook) {
    s.push({
      key: "book",
      bg: BG.vellum,
      body: (
        <>
          <Kicker>Your book of the year</Kicker>
          <p className="text-5xl sm:text-6xl font-bold leading-tight mb-4" style={display}>{me.topBook.name}</p>
          <Line className="text-stone-mid">{plural(me.topBook.count, "reflection")}</Line>
          {me.books > 1 && <Small>You burped across {fmt(me.books)} books of the Bible in all.</Small>}
        </>
      ),
    });
  }

  if (me.longestStreak >= 2) {
    s.push({
      key: "streak",
      bg: BG.ember,
      dark: true,
      body: (
        <>
          <Kicker>Your longest run</Kicker>
          <Big><CountUp to={me.longestStreak} ms={900} /></Big>
          <Line>days in a row 🔥</Line>
          <Small>Reflecting on the reading, day after day. That&rsquo;s the Berean way.</Small>
        </>
      ),
    });
  }

  if (me.rank && me.reflectors > 1 && (me.rank <= 5 || me.rank <= Math.ceil(me.reflectors / 3))) {
    s.push({
      key: "rank",
      bg: BG.navy,
      dark: true,
      body: (
        <>
          <Kicker>Out of {fmt(me.reflectors)} people who burped</Kicker>
          {me.rank === 1 ? (
            <>
              <Big>#1</Big>
              <Line>The most burps of anyone this year.</Line>
            </>
          ) : (
            <>
              <Line>You were in the</Line>
              <p className="text-6xl sm:text-7xl font-bold my-4 text-[#E2C27A]" style={display}>top {me.rank}</p>
              <Line>burpers of 2026</Line>
            </>
          )}
        </>
      ),
    });
  }

  const extras = [
    me.busiestMonth && `Your busiest month was ${me.busiestMonth}`,
    me.longestReflectionWords >= 150 && `Your longest burp ran to ${fmt(me.longestReflectionWords)} words`,
    me.comments > 0 && `You replied to others ${plural(me.comments, "time")}`,
    me.libraryPieces > 0 && `You added ${plural(me.libraryPieces, "piece")} to the Library`,
    me.awardsVoted > 0 && `You voted in ${plural(me.awardsVoted, "award")} at the BURP Awards`,
    me.joinedSecretSanta && "You joined Secret Santa 🎁",
  ].filter(Boolean) as string[];
  if (extras.length) {
    s.push({
      key: "extras",
      bg: BG.plum,
      dark: true,
      body: (
        <>
          <Kicker>And also…</Kicker>
          <ul className="space-y-4 text-left max-w-xs mx-auto">
            {extras.map((e, i) => (
              <li key={e} className="text-lg leading-snug animate-[fadeUp_.5s_ease-out_both]" style={{ ...display, animationDelay: `${0.15 + i * 0.2}s` }}>
                <span className="text-[#E2C27A] mr-2">✦</span>
                {e}
              </li>
            ))}
          </ul>
        </>
      ),
    });
  }
  return s;
}

function communitySlides(c: WrappedCommunity, signedIn: boolean): Slide[] {
  const s: Slide[] = [
    {
      key: "together",
      bg: BG.gold,
      body: (
        <>
          <Kicker>{signedIn ? "Now, all of us together" : `BURP in ${c.year}`}</Kicker>
          <Line>We burped</Line>
          <Big><CountUp to={c.reflections} /></Big>
          <Line>times this year</Line>
          <Small>
            {fmt(c.words)} words from {plural(c.reflectors, "named member")}
            {c.anonymousReflections > 0 && ` and ${fmt(c.anonymousReflections)} anonymous reflections`}.
          </Small>
        </>
      ),
    },
    {
      key: "word",
      bg: BG.navy,
      dark: true,
      body: (
        <>
          <Kicker>Feasting on the Word</Kicker>
          <Line>We&rsquo;re on day</Line>
          <Big><CountUp to={c.planDay} /></Big>
          <Line>of 365</Line>
          <Small>
            {fmt(c.booksSoFar)} books of the Bible read together so far
            {c.topBook && <> — and {c.topBook.name} got us talking the most</>}.
          </Small>
        </>
      ),
    },
  ];

  if (c.newMembers > 0) {
    s.push({
      key: "members",
      bg: BG.forest,
      dark: true,
      body: (
        <>
          <Kicker>The table got bigger</Kicker>
          <Big><CountUp to={c.newMembers} /></Big>
          <Line>new members joined BURP</Line>
          <Small>{c.busiestMonth && `${c.busiestMonth} was our busiest month for burps. `}Welcome, all of you.</Small>
        </>
      ),
    });
  }

  const love = [
    c.birthdayMessages > 0 && { n: c.birthdayMessages, label: `birthday wishes on ${plural(c.birthdayCards, "card")}` },
    c.gatheringGuests > 0 && { n: c.gatheringGuests, label: "seats filled at our gatherings" },
    c.stones > 0 && { n: c.stones, label: "testimonies set in stone" },
    c.libraryPieces > 0 && { n: c.libraryPieces, label: "poems, devotions and teachings shared" },
    c.sharehouseNeeds > 0 && { n: c.sharehouseNeeds, label: "burdens carried together" },
  ].filter(Boolean) as { n: number; label: string }[];
  if (love.length) {
    s.push({
      key: "love",
      bg: BG.ember,
      dark: true,
      body: (
        <>
          <Kicker>Love in action</Kicker>
          <ul className="space-y-5 text-left max-w-xs mx-auto">
            {love.map((l, i) => (
              <li key={l.label} className="flex items-baseline gap-3 animate-[fadeUp_.5s_ease-out_both]" style={{ animationDelay: `${0.15 + i * 0.2}s` }}>
                <span className="text-4xl font-bold min-w-[3.5rem] text-right" style={display}>{fmt(l.n)}</span>
                <span className="text-base leading-snug opacity-90">{l.label}</span>
              </li>
            ))}
          </ul>
        </>
      ),
    });
  }
  return s;
}

export default function WrappedClient() {
  const [data, setData] = useState<Wrapped | null>(null);
  const [failed, setFailed] = useState(false);
  const [started, setStarted] = useState(false);
  const [i, setI] = useState(0);
  const [copied, setCopied] = useState(false);
  const confetti = useRef<ConfettiHandle>(null);

  useEffect(() => {
    let live = true;
    token()
      .then((t) => getWrapped(t))
      .then((w) => live && setData(w))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const slides: Slide[] = data
    ? [
        ...(data.me ? mySlides(data.me) : []),
        ...communitySlides(data.community, data.signedIn),
        ...(data.me
          ? [
              {
                key: "persona",
                bg: BG.navy,
                dark: true,
                celebrate: true,
                body: (
                  <>
                    <Kicker>{data.me.firstName}, your 2026 BURP type</Kicker>
                    <div className="text-7xl mb-5" aria-hidden>{data.me.persona.emoji}</div>
                    <p className="text-5xl sm:text-6xl font-bold leading-tight mb-5 text-[#E2C27A]" style={display}>
                      {data.me.persona.title}
                    </p>
                    <Line className="opacity-90 max-w-sm mx-auto">{data.me.persona.line}</Line>
                    <div className="mt-8 grid grid-cols-3 gap-2 max-w-xs mx-auto text-center">
                      {[
                        [data.me.reflections, "burps"],
                        [data.me.longestStreak, "day run"],
                        [data.me.books, "books"],
                      ].map(([n, l]) => (
                        <div key={l as string} className="rounded-2xl bg-white/10 py-3">
                          <p className="text-2xl font-bold" style={display}>{fmt(n as number)}</p>
                          <p className="text-[10px] uppercase tracking-widest opacity-70" style={accent}>{l}</p>
                        </div>
                      ))}
                    </div>
                    <p className="mt-6 text-[11px] uppercase tracking-[0.3em] opacity-60" style={accent}>
                      burp.ink/wrapped · screenshot &amp; share
                    </p>
                  </>
                ),
              } satisfies Slide,
            ]
          : []),
        { key: "end", bg: BG.vellum, body: null },
      ]
    : [];
  const total = slides.length;
  const slide = slides[i];

  const go = useCallback(
    (to: number) => {
      const next = Math.max(0, Math.min(total - 1, to));
      setI(next);
    },
    [total]
  );

  useEffect(() => {
    if (slide?.celebrate) confetti.current?.burst({ count: 160, power: 1.2 });
  }, [slide?.celebrate, i]);

  useEffect(() => {
    if (!started) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        go(i + 1);
      } else if (e.key === "ArrowLeft") go(i - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [started, i, go]);

  async function share() {
    const url = `${window.location.origin}/wrapped`;
    const text = data?.me
      ? `I'm "${data.me.persona.title}" ${data.me.persona.emoji} on BURP this year. See your BURP Wrapped 2026:`
      : "See BURP's 2026 Wrapped:";
    if (navigator.share) {
      try {
        await navigator.share({ title: "BURP Wrapped 2026", text, url });
        return;
      } catch {
        /* cancelled — fall through to copy */
      }
    }
    await navigator.clipboard?.writeText(`${text} ${url}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  // ── Intro ────────────────────────────────────────────────────────────────
  if (!started) {
    return (
      <main className="min-h-[100dvh] flex flex-col items-center justify-center px-6 text-center text-white" style={{ background: BG.navy }}>
        <Link href="/" className="absolute top-5 left-5 text-xs font-bold tracking-widest uppercase text-white/60 hover:text-white" style={accent}>
          ← BURP
        </Link>
        <p className="text-[11px] font-bold uppercase tracking-[0.35em] text-[#E2C27A] mb-5" style={accent}>
          Feast · Reflect · Burp
        </p>
        <h1 className="text-6xl sm:text-8xl font-bold leading-[0.95] mb-2" style={display}>
          BURP
          <br />
          Wrapped
        </h1>
        <p className="text-7xl sm:text-9xl font-bold text-[#E2C27A] mb-8 [animation:award-shine_3s_ease-in-out_infinite]" style={display}>
          2026
        </p>
        {!data && !failed && <p className="text-sm text-white/60">Gathering your year…</p>}
        {failed && <p className="text-sm text-red-200">Couldn&rsquo;t load Wrapped. Please refresh.</p>}
        {data && (
          <>
            <p className="text-lg text-white/85 max-w-sm mb-8 leading-relaxed" style={display}>
              {data.me
                ? `${data.me.firstName}, let's look back at your year at the table.`
                : "The burps, the books and the people — BURP's year in review."}
            </p>
            <button
              onClick={() => {
                setI(0);
                setStarted(true);
              }}
              className="px-10 py-4 rounded-full bg-[#E2C27A] text-[#14233A] font-bold text-xs tracking-[0.25em] uppercase hover:scale-105 transition-transform"
              style={accent}
            >
              {data.me ? "Show me my year" : "See our year"}
            </button>
            {!data.signedIn && (
              <p className="mt-6 text-sm text-white/70">
                Want your own Wrapped?{" "}
                <Link href="/signin?redirect=/wrapped" className="underline underline-offset-4 text-white">
                  Sign in
                </Link>{" "}
                or{" "}
                <Link href="/signin?mode=signup&redirect=/wrapped" className="underline underline-offset-4 text-white">
                  create an account
                </Link>
                .
              </p>
            )}
          </>
        )}
      </main>
    );
  }

  // ── Stories ──────────────────────────────────────────────────────────────
  return (
    <main className="fixed inset-0 flex items-center justify-center bg-[#0C1626]">
      <Confetti ref={confetti} colors={["#E2C27A", "#F3E3B5", "#ffffff", "#C9A04F", "#E0793D"]} />
      <div
        className={`relative w-full h-full sm:h-[min(92dvh,860px)] sm:max-w-[min(480px,52dvh)] sm:rounded-[2rem] overflow-hidden shadow-2xl transition-[background] duration-700 ${
          slide.dark ? "text-white" : "text-[#14233A]"
        }`}
        style={{ background: slide.bg }}
      >
        {/* Progress */}
        <div className="absolute top-0 inset-x-0 z-20 flex gap-1 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          {slides.map((s, n) => (
            <span key={s.key} className={`h-1 flex-1 rounded-full ${slide.dark ? "bg-white/25" : "bg-black/15"}`}>
              <span
                className={`block h-full rounded-full transition-all duration-300 ${slide.dark ? "bg-white" : "bg-[#14233A]"}`}
                style={{ width: n <= i ? "100%" : "0%" }}
              />
            </span>
          ))}
        </div>
        <Link
          href="/"
          aria-label="Close"
          className={`absolute z-30 top-7 right-4 h-9 w-9 flex items-center justify-center rounded-full text-xl ${
            slide.dark ? "text-white/70 hover:text-white" : "text-black/50 hover:text-black"
          }`}
        >
          ×
        </Link>

        {/* Tap zones */}
        {slide.key !== "end" && (
          <>
            <button aria-label="Previous" onClick={() => go(i - 1)} className="absolute z-10 left-0 top-0 h-full w-1/3" />
            <button aria-label="Next" onClick={() => go(i + 1)} className="absolute z-10 right-0 top-0 h-full w-2/3" />
          </>
        )}

        <div key={slide.key} className="relative h-full flex flex-col items-center justify-center px-8 text-center animate-[fadeUp_.5s_ease-out]">
          {slide.key === "end" ? (
            <div className="relative z-20">
              <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-[#9B7A35] mb-6" style={accent}>
                Thank you for a beautiful year
              </p>
              <p className="text-5xl sm:text-6xl font-bold leading-tight mb-4" style={display}>
                Here&rsquo;s to 2027
              </p>
              <p className="text-lg italic text-[#5B5145] mb-1" style={display}>
                &ldquo;Search the scriptures daily.&rdquo;
              </p>
              <p className="text-xs uppercase tracking-widest text-[#8A7E6E] mb-10" style={accent}>
                Acts 17:11
              </p>
              <div className="flex flex-col gap-3 w-64 mx-auto">
                <button onClick={share} className="px-6 py-4 rounded-full bg-[#14233A] text-white font-bold text-xs tracking-[0.2em] uppercase" style={accent}>
                  {copied ? "Link copied ✓" : "Share Wrapped"}
                </button>
                <button onClick={() => go(0)} className="px-6 py-3.5 rounded-full border border-[#14233A]/40 font-bold text-xs tracking-[0.2em] uppercase" style={accent}>
                  Watch again
                </button>
                <Link href="/burp-it" className="px-6 py-3 text-sm font-semibold underline underline-offset-4">
                  Go to today&rsquo;s reading →
                </Link>
                {!data?.signedIn && (
                  <Link href="/signin?redirect=/wrapped" className="text-sm underline underline-offset-4">
                    Sign in to see your own Wrapped
                  </Link>
                )}
              </div>
            </div>
          ) : (
            slide.body
          )}
        </div>

        {i === 0 && (
          <p className={`absolute bottom-6 inset-x-0 text-center text-[10px] uppercase tracking-[0.3em] animate-pulse ${slide.dark ? "text-white/50" : "text-black/40"}`} style={accent}>
            Tap to continue
          </p>
        )}
      </div>
    </main>
  );
}
