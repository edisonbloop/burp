"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { claimMyName, getSecretSantaView } from "@/lib/secretsanta-actions";
import type { SecretSantaName, SecretSantaView } from "@/types/secretsanta";

const accent = { fontFamily: "var(--font-accent)" };
const display = { fontFamily: "var(--font-display)" };

/* ── Decorative: gentle falling snow, purely CSS-driven ─────────────────── */
function Snowfall() {
  const flakes = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        left: (i * 6.3) % 100,
        delay: (i * 1.7) % 12,
        duration: 10 + ((i * 3) % 8),
        drift: (i % 2 === 0 ? 1 : -1) * (20 + ((i * 5) % 40)),
        size: 4 + (i % 3) * 3,
      })),
    []
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {flakes.map((f, i) => (
        <span
          key={i}
          className="absolute top-0 rounded-full bg-white/70 animate-santa-snowfall"
          style={{
            left: `${f.left}%`,
            width: f.size,
            height: f.size,
            animationDelay: `${f.delay}s`,
            animationDuration: `${f.duration}s`,
            ["--drift" as string]: `${f.drift}px`,
          }}
        />
      ))}
    </div>
  );
}

/* ── Decorative: one-shot confetti burst for the reveal moment ──────────── */
function ConfettiBurst() {
  const colors = ["var(--color-gold)", "var(--color-gold-soft)", "var(--color-success-earthen)", "var(--color-danger-earthen)"];
  const pieces = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        left: (i * 3.7) % 100,
        delay: (i * 0.05) % 1.2,
        duration: 2 + (i % 3) * 0.6,
        color: colors[i % colors.length],
        size: 6 + (i % 3) * 3,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-10" aria-hidden="true">
      {pieces.map((p, i) => (
        <span
          key={i}
          className="absolute top-0 animate-santa-confetti"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size * 0.4,
            backgroundColor: p.color,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            borderRadius: 2,
          }}
        />
      ))}
    </div>
  );
}

/** Whole calendar days until December 25 (0 on the day itself). */
function daysUntilChristmas(): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let christmas = new Date(now.getFullYear(), 11, 25);
  if (today > christmas) christmas = new Date(now.getFullYear() + 1, 11, 25);
  return Math.round((christmas.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export default function SecretSantaPage() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [view, setView] = useState<SecretSantaView | null>(null);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<SecretSantaName | null>(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  // Computed after mount so the server-rendered HTML can't disagree with the visitor's clock.
  const [daysLeft, setDaysLeft] = useState<number | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setLoadError("");
      setDaysLeft(daysUntilChristmas());
      try {
        const v = await getSecretSantaView();
        if (!active) return;
        setView(v);
      } catch (e) {
        if (!active) return;
        setLoadError(
          e instanceof Error ? e.message : "Something went wrong loading Secret Santa."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [retryCount]);

  async function handleReveal() {
    if (!chosen) return;
    setError("");
    setPicking(true);
    try {
      const res = await claimMyName(chosen.id);
      if (res.error || !res.recipientName) {
        setError(res.error || "Something went wrong. Please try again.");
        // The list may be stale (e.g. the name was just taken) — refresh it.
        try {
          setView(await getSecretSantaView());
        } catch {
          /* keep the current list */
        }
        return;
      }
      setView({
        state: "assigned",
        roundYear: view?.state === "choose" ? view.roundYear : new Date().getFullYear(),
        giverName: chosen.name,
        recipientName: res.recipientName,
      });
      setChosen(null);
      setShowConfetti(true);
      setTimeout(() => setShowConfetti(false), 3000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setPicking(false);
    }
  }

  const filteredNames = useMemo(() => {
    if (view?.state !== "choose") return [];
    const q = query.trim().toLowerCase();
    return q ? view.names.filter((n) => n.name.toLowerCase().includes(q)) : view.names;
  }, [view, query]);

  return (
    <main className="flex flex-col flex-1 min-h-screen bg-vellum text-ink">
      <div className="w-full bg-parchment-soft border-b border-stone-edge py-4 px-4 sm:px-6">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <Link
            href="/"
            className="text-xs font-bold tracking-widest text-stone uppercase hover:text-ink transition-colors duration-140"
            style={accent}
          >
            ← B U R P
          </Link>
        </div>
      </div>

      {/* Festive hero */}
      <section
        className="relative py-16 px-4 text-center border-b border-stone-edge/50 overflow-hidden"
        style={{
          background:
            "radial-gradient(ellipse 120% 90% at 50% 0%, var(--color-gold-wash) 0%, var(--color-vellum) 70%)",
        }}
      >
        <Snowfall />
        <div className="relative z-10">
          <div className="flex items-center justify-center gap-3 mb-4 text-2xl">
            <span className="animate-santa-twinkle" style={{ animationDelay: "0s" }}>✨</span>
            <span className="text-4xl">🎄</span>
            <span className="animate-santa-twinkle" style={{ animationDelay: "1.1s" }}>✨</span>
          </div>
          <span
            className="text-[10px] font-bold tracking-widest text-gold-deep uppercase block mb-3"
            style={accent}
          >
            A Little Christmas Cheer
          </span>
          <h1
            className="text-5xl sm:text-6xl font-bold text-ink tracking-tight leading-tight mb-3"
            style={display}
          >
            Secret Santa
          </h1>
          <p
            className="text-xs text-stone-mid uppercase tracking-widest font-semibold min-h-4"
            style={accent}
          >
            {daysLeft === null
              ? ""
              : daysLeft === 0
                ? "🎅 Merry Christmas!"
                : `🎅 ${daysLeft} ${daysLeft === 1 ? "day" : "days"} until Christmas`}
          </p>
        </div>
      </section>

      <section className="relative flex-1 w-full max-w-lg mx-auto px-4 sm:px-6 py-14 text-center">
        {loading && (
          <div className="py-10">
            <div className="text-3xl mb-3 animate-santa-twinkle">🎁</div>
            <p className="text-sm text-stone-mid">Loading…</p>
          </div>
        )}

        {!loading && loadError && (
          <div>
            <h2 className="text-2xl font-bold text-ink mb-3" style={display}>
              Couldn&rsquo;t load Secret Santa
            </h2>
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-3 mb-6">
              {loadError}
            </p>
            <button
              onClick={() => setRetryCount((c) => c + 1)}
              className="px-6 py-3 rounded-xl bg-ink hover:bg-stone text-vellum font-semibold text-sm transition-colors"
            >
              Try Again
            </button>
          </div>
        )}

        {!loading && !loadError && view?.state === "no_round" && (
          <div className="p-8 rounded-3xl border border-stone-edge bg-parchment-soft">
            <div className="text-3xl mb-4">⛄</div>
            <h2 className="text-2xl font-bold text-ink mb-3" style={display}>
              Not started yet
            </h2>
            <p className="text-sm text-stone-mid leading-relaxed">
              Secret Santa hasn&rsquo;t begun this year. Check back soon!
            </p>
          </div>
        )}

        {!loading && !loadError && view?.state === "choose" && !view.isActive && (
          <div className="p-8 rounded-3xl border border-stone-edge bg-parchment-soft">
            <div className="text-3xl mb-4">🎀</div>
            <h2 className="text-2xl font-bold text-ink mb-3" style={display}>
              Picking is closed
            </h2>
            <p className="text-sm text-stone-mid leading-relaxed">
              Picking for the {view.roundYear} Secret Santa is closed for now. If you still need
              your match, reach out to an admin.
            </p>
          </div>
        )}

        {/* Step 1: find your own name */}
        {!loading && !loadError && view?.state === "choose" && view.isActive && !chosen && (
          <div className="p-6 sm:p-8 rounded-3xl border-2 border-gold-soft/60 bg-gradient-to-b from-gold-wash/40 to-parchment-soft">
            <div className="text-5xl mb-4">🎁</div>
            <h2 className="text-2xl font-bold text-ink mb-3" style={display}>
              First, who are you?
            </h2>
            <p className="text-sm text-stone-mid mb-5 leading-relaxed max-w-sm mx-auto">
              Tap your own name to find out who you&rsquo;re gifting for the {view.roundYear} Secret
              Santa.
            </p>
            <label htmlFor="santa-name-search" className="sr-only">
              Search for your name
            </label>
            <input
              id="santa-name-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search for your name…"
              autoComplete="off"
              className="w-full px-4 py-3 mb-3 rounded-xl border border-stone-edge bg-white text-sm text-ink placeholder:text-stone-light focus:outline-none focus:border-gold"
            />
            {error && (
              <p className="mb-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                {error}
              </p>
            )}
            <ul className="max-h-80 overflow-y-auto space-y-1.5 text-left pr-1">
              {filteredNames.map((n) => (
                <li key={n.id}>
                  <button
                    onClick={() => {
                      setError("");
                      setChosen(n);
                    }}
                    disabled={n.taken}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-stone-edge bg-white text-sm font-medium text-ink text-left transition-colors hover:border-gold disabled:bg-parchment-soft disabled:text-stone-light disabled:hover:border-stone-edge disabled:cursor-not-allowed"
                  >
                    <span className="truncate">{n.name}</span>
                    {n.taken && (
                      <span
                        className="text-[9px] font-bold uppercase tracking-wider flex-shrink-0"
                        style={accent}
                      >
                        Already picked
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
            {filteredNames.length === 0 && (
              <p className="text-sm text-stone-mid py-4">
                {view.names.length === 0
                  ? "The list of names isn't ready yet. Check back soon!"
                  : "No name matches that. Check the spelling, or ask an admin to add you."}
              </p>
            )}
          </div>
        )}

        {/* Step 2: confirm, then reveal */}
        {!loading && !loadError && view?.state === "choose" && view.isActive && chosen && (
          <div className="p-8 rounded-3xl border-2 border-gold-soft/60 bg-gradient-to-b from-gold-wash/40 to-parchment-soft">
            <div className="text-5xl mb-4">🎁</div>
            <p className="text-sm text-stone-mid mb-1">You are</p>
            <h2 className="text-3xl font-bold text-ink mb-4 leading-tight" style={display}>
              {chosen.name}
            </h2>
            <p className="text-sm text-stone-mid mb-7 leading-relaxed max-w-sm mx-auto">
              Each name can only be used once, and your match will only show on this device.
              Please only reveal your own. 🤫
            </p>
            <button
              onClick={handleReveal}
              disabled={picking}
              className="px-9 py-4 rounded-full bg-ink hover:bg-stone text-vellum font-bold text-sm tracking-wide uppercase transition-all disabled:opacity-60 animate-santa-glow hover:scale-105"
              style={accent}
            >
              {picking ? "Picking…" : "🎁 Reveal My Secret Santa"}
            </button>
            <div className="mt-5">
              <button
                onClick={() => {
                  setError("");
                  setChosen(null);
                }}
                disabled={picking}
                className="text-xs font-semibold text-stone-mid underline underline-offset-2 hover:text-ink"
              >
                That&rsquo;s not me — go back
              </button>
            </div>
            {error && (
              <p className="mt-4 text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                {error}
              </p>
            )}
          </div>
        )}

        {!loading && !loadError && view?.state === "assigned" && (
          <div className="relative">
            {showConfetti && <ConfettiBurst />}
            <div className="relative z-20 animate-santa-reveal">
              <span
                className="text-[10px] font-bold tracking-widest text-gold-deep uppercase inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gold-wash border border-gold-soft/50 mb-5"
                style={accent}
              >
                🔒 {view.roundYear} · Shhh, it&rsquo;s a secret
              </span>

              <p className="text-sm text-stone-mid mb-2">{view.giverName}, you&rsquo;re gifting</p>
              <h2 className="text-5xl font-bold text-ink mb-6 leading-tight" style={display}>
                {view.recipientName}
              </h2>

              <div className="text-left mb-6 p-4 rounded-2xl bg-parchment-soft border border-stone-edge">
                <p className="text-sm text-stone-mid leading-relaxed">
                  📸 Take a screenshot or write the name down. It will only show again on this
                  device.
                </p>
              </div>

              <p className="text-xs text-stone-light leading-relaxed">
                Surprise them with a gift by December 25. Keep it a secret — that&rsquo;s the fun
                part! 🤫🎄
              </p>
            </div>
          </div>
        )}
      </section>

      <footer className="bg-parchment-deep border-t border-stone-edge py-12 px-4 text-center">
        <p
          className="text-[10px] text-stone-light leading-relaxed uppercase tracking-widest"
          style={accent}
        >
          BURP · FEAST · REFLECT · QUESTION · GROW
        </p>
      </footer>
    </main>
  );
}
