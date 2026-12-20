"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import { getSecretSantaView, joinSecretSanta, leaveSecretSanta } from "@/lib/secretsanta-actions";
import { SANTA_HINT_MAX, SANTA_NAME_MAX, type SecretSantaView } from "@/types/secretsanta";

async function token() {
  const { data } = await getSupabaseBrowserClient().auth.getSession();
  return data.session?.access_token ?? null;
}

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

const card = "p-6 sm:p-8 rounded-3xl border-2 border-gold-soft/60 bg-gradient-to-b from-gold-wash/40 to-parchment-soft";
const primary =
  "px-8 py-4 rounded-full bg-ink hover:bg-stone text-vellum font-bold text-xs tracking-[0.2em] uppercase transition-all disabled:opacity-60";
const field =
  "w-full px-4 py-3 rounded-xl border border-stone-edge bg-white text-base text-ink placeholder:text-stone-light focus:outline-none focus:border-gold";

export default function SecretSantaPage() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [view, setView] = useState<SecretSantaView | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  // Computed after mount so the server-rendered HTML can't disagree with the visitor's clock.
  const [daysLeft, setDaysLeft] = useState<number | null>(null);

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => {
        setLoading(true);
        setLoadError("");
        setDaysLeft(daysUntilChristmas());
        return token();
      })
      .then((t) => getSecretSantaView(t))
      .then((v) => {
        if (!active) return;
        setView(v);
        if (v.state === "signed_in") {
          setName(v.me?.name ?? v.accountName);
          setHint(v.me?.hint ?? "");
        }
      })
      .catch((e) => active && setLoadError(e instanceof Error ? e.message : "Something went wrong loading Secret Santa."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [retryCount]);

  async function reload() {
    const v = await getSecretSantaView(await token());
    setView(v);
    if (v.state === "signed_in") {
      setName(v.me?.name ?? v.accountName);
      setHint(v.me?.hint ?? "");
    }
  }

  async function join() {
    setError("");
    setBusy(true);
    try {
      const res = await joinSecretSanta(await token(), { name, hint });
      if (res.error) return setError(res.error);
      setEditing(false);
      await reload();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    if (!confirm("Leave this year's Secret Santa?")) return;
    setError("");
    setBusy(true);
    try {
      const res = await leaveSecretSanta(await token());
      if (res.error) return setError(res.error);
      await reload();
    } finally {
      setBusy(false);
    }
  }

  function reveal() {
    setRevealed(true);
    setShowConfetti(true);
    setTimeout(() => setShowConfetti(false), 3000);
  }

  const ready = !loading && !loadError && view;
  const errorBox = error && (
    <p className="mt-4 text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-3">{error}</p>
  );

  const joinForm = view?.state === "signed_in" && (
    <div className="text-left space-y-4">
      <label className="block">
        <span className="block text-xs font-semibold text-stone-mid mb-1.5">Your name — what your Secret Santa will see</span>
        <input value={name} onChange={(e) => setName(e.target.value.slice(0, SANTA_NAME_MAX))} placeholder="e.g. Caleb Mensah" className={field} />
        <span className="block text-[11px] text-stone-light mt-1">Use your full name so they know exactly who you are.</span>
      </label>
      <label className="block">
        <span className="block text-xs font-semibold text-stone-mid mb-1.5">
          Gift hint <span className="font-normal text-stone-light">— optional</span>
        </span>
        <textarea
          value={hint}
          onChange={(e) => setHint(e.target.value.slice(0, SANTA_HINT_MAX))}
          rows={2}
          placeholder="Things you like, sizes, or “no chocolate please”"
          className={`${field} resize-none`}
        />
      </label>
      {errorBox}
    </div>
  );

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
        style={{ background: "radial-gradient(ellipse 120% 90% at 50% 0%, var(--color-gold-wash) 0%, var(--color-vellum) 70%)" }}
      >
        <Snowfall />
        <div className="relative z-10">
          <div className="flex items-center justify-center gap-3 mb-4 text-2xl">
            <span className="animate-santa-twinkle" style={{ animationDelay: "0s" }}>✨</span>
            <span className="text-4xl">🎄</span>
            <span className="animate-santa-twinkle" style={{ animationDelay: "1.1s" }}>✨</span>
          </div>
          <span className="text-[10px] font-bold tracking-widest text-gold-deep uppercase block mb-3" style={accent}>
            A Little Christmas Cheer
          </span>
          <h1 className="text-5xl sm:text-6xl font-bold text-ink tracking-tight leading-tight mb-3" style={display}>
            Secret Santa
          </h1>
          <p className="text-xs text-stone-mid uppercase tracking-widest font-semibold min-h-4" style={accent}>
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
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-3 mb-6">{loadError}</p>
            <button
              onClick={() => setRetryCount((c) => c + 1)}
              className="px-6 py-3 rounded-xl bg-ink hover:bg-stone text-vellum font-semibold text-sm transition-colors"
            >
              Try Again
            </button>
          </div>
        )}

        {ready && view.state === "no_round" && (
          <div className="p-8 rounded-3xl border border-stone-edge bg-parchment-soft">
            <div className="text-3xl mb-4">⛄</div>
            <h2 className="text-2xl font-bold text-ink mb-3" style={display}>
              Not started yet
            </h2>
            <p className="text-sm text-stone-mid leading-relaxed">Secret Santa hasn&rsquo;t begun this year. Check back soon!</p>
          </div>
        )}

        {/* Signed out */}
        {ready && view.state === "signed_out" && (
          <div className={card}>
            <div className="text-5xl mb-4">🎁</div>
            <h2 className="text-2xl font-bold text-ink mb-3" style={display}>
              {view.joiningOpen ? `Join the ${view.roundYear} Secret Santa` : "Names have been drawn"}
            </h2>
            <p className="text-sm text-stone-mid mb-6 leading-relaxed max-w-sm mx-auto">
              {view.joiningOpen
                ? "Sign in to join. Once everyone's in, names are drawn and you'll see who you're gifting right here."
                : "Sign in to see who you're gifting."}
              {view.entrants > 0 && view.joiningOpen && (
                <span className="block mt-2 font-semibold text-ink">
                  {view.entrants} {view.entrants === 1 ? "person has" : "people have"} joined so far.
                </span>
              )}
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <Link href="/signin?redirect=/secret-santa" className={`flex-1 text-center whitespace-nowrap ${primary}`} style={accent}>
                Sign in
              </Link>
              <Link
                href="/signin?mode=signup&redirect=/secret-santa"
                className="flex-1 text-center whitespace-nowrap px-6 py-4 rounded-full border border-ink text-ink font-bold text-xs tracking-[0.15em] uppercase hover:bg-ink hover:text-vellum transition-all"
                style={accent}
              >
                Create an account
              </Link>
            </div>
            <p className="text-xs text-stone-light mt-4">You&rsquo;ll come straight back here.</p>
          </div>
        )}

        {/* Signed in, not joined */}
        {ready && view.state === "signed_in" && !view.me && (
          <div className={card}>
            <div className="text-5xl mb-4">🎁</div>
            {view.joiningOpen ? (
              <>
                <h2 className="text-2xl font-bold text-ink mb-3" style={display}>
                  Join the {view.roundYear} Secret Santa
                </h2>
                <p className="text-sm text-stone-mid mb-6 leading-relaxed max-w-sm mx-auto">
                  Once everyone&rsquo;s in, names are drawn and you&rsquo;ll see who you&rsquo;re gifting right here.
                  {view.entrants > 0 && ` ${view.entrants} ${view.entrants === 1 ? "person has" : "people have"} joined so far.`}
                </p>
                {joinForm}
                <button onClick={join} disabled={busy} className={`mt-6 ${primary} animate-santa-glow`} style={accent}>
                  {busy ? "Joining…" : "🎄 I'm in"}
                </button>
              </>
            ) : (
              <>
                <h2 className="text-2xl font-bold text-ink mb-3" style={display}>
                  Joining has closed
                </h2>
                <p className="text-sm text-stone-mid leading-relaxed max-w-sm mx-auto">
                  Names for the {view.roundYear} Secret Santa have been drawn. If you&rsquo;d still like to take part, ask an
                  admin to add you.
                </p>
              </>
            )}
          </div>
        )}

        {/* Joined, waiting for the draw (or to be fitted in) */}
        {ready && view.state === "signed_in" && view.me && !view.match && (
          <div className={card}>
            {editing ? (
              <>
                <h2 className="text-2xl font-bold text-ink mb-5" style={display}>
                  Edit your details
                </h2>
                {joinForm}
                <div className="mt-6 flex items-center justify-center gap-4">
                  <button onClick={() => setEditing(false)} className="text-sm text-stone-mid hover:text-ink">
                    Cancel
                  </button>
                  <button onClick={join} disabled={busy} className={primary} style={accent}>
                    {busy ? "Saving…" : "Save"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="text-5xl mb-4">🎉</div>
                <h2 className="text-2xl font-bold text-ink mb-3" style={display}>
                  You&rsquo;re in, {view.me.name.split(" ")[0]}!
                </h2>
                <p className="text-sm text-stone-mid mb-5 leading-relaxed max-w-sm mx-auto">
                  {view.drawn
                    ? "You joined after names were drawn, so an admin will fit you in soon. Check back here."
                    : `${view.entrants} ${view.entrants === 1 ? "person has" : "people have"} joined. Once names are drawn, come back here to see who you're gifting.`}
                </p>
                <div className="text-left p-4 rounded-2xl bg-white/70 border border-stone-edge text-sm space-y-1">
                  <p>
                    <span className="text-stone-mid">Your Secret Santa will see: </span>
                    <span className="font-semibold text-ink">{view.me.name}</span>
                  </p>
                  {view.me.hint && (
                    <p>
                      <span className="text-stone-mid">Your hint: </span>
                      <span className="text-ink">{view.me.hint}</span>
                    </p>
                  )}
                </div>
                <div className="mt-5 flex items-center justify-center gap-5 text-xs font-semibold">
                  <button onClick={() => setEditing(true)} className="text-stone-mid underline underline-offset-2 hover:text-ink">
                    Edit name or hint
                  </button>
                  {!view.drawn && (
                    <button onClick={leave} disabled={busy} className="text-stone-light underline underline-offset-2 hover:text-red-600">
                      Leave
                    </button>
                  )}
                </div>
                {errorBox}
              </>
            )}
          </div>
        )}

        {/* Matched: tap to reveal (so nobody nearby sees it by accident) */}
        {ready && view.state === "signed_in" && view.match && !revealed && (
          <div className={card}>
            <div className="text-5xl mb-4 animate-santa-twinkle">🎁</div>
            <h2 className="text-2xl font-bold text-ink mb-3" style={display}>
              Names have been drawn!
            </h2>
            <p className="text-sm text-stone-mid mb-7 leading-relaxed max-w-sm mx-auto">
              Make sure nobody&rsquo;s looking over your shoulder. 🤫
            </p>
            <button onClick={reveal} className={`${primary} animate-santa-glow hover:scale-105`} style={accent}>
              🎁 Reveal who I&rsquo;m gifting
            </button>
          </div>
        )}

        {ready && view.state === "signed_in" && view.match && revealed && (
          <div className="relative">
            {showConfetti && <ConfettiBurst />}
            <div className="relative z-20 animate-santa-reveal">
              <span
                className="text-[10px] font-bold tracking-widest text-gold-deep uppercase inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gold-wash border border-gold-soft/50 mb-5"
                style={accent}
              >
                🔒 {view.roundYear} · Shhh, it&rsquo;s a secret
              </span>
              <p className="text-sm text-stone-mid mb-2">{view.me?.name.split(" ")[0]}, you&rsquo;re gifting</p>
              <h2 className="text-5xl font-bold text-ink mb-6 leading-tight" style={display}>
                {view.match.name}
              </h2>
              {view.match.hint && (
                <div className="text-left mb-6 p-4 rounded-2xl bg-white border border-gold-soft/60">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-gold-deep mb-1" style={accent}>
                    Their hint
                  </p>
                  <p className="text-sm text-ink leading-relaxed">{view.match.hint}</p>
                </div>
              )}
              <p className="text-xs text-stone-light leading-relaxed">
                You can come back and check any time — just sign in. Surprise them by December 25, and keep it a secret!
                🤫🎄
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
