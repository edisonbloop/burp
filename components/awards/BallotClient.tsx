"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import {
  castAwardVote,
  clearAwardVote,
  getAwardBallot,
  requestAwardMatch,
  startAwardBallotByPhone,
} from "@/lib/awards-actions";
import {
  AWARD_CATEGORIES,
  AWARD_REASON_MAX,
  type AwardBallot,
  type AwardNominee,
  type MyAwardVote,
} from "@/types/awards";
import Initials from "./Initials";

const accent = { fontFamily: "var(--font-accent)" };
const display = { fontFamily: "var(--font-display)" };
const TOTAL = AWARD_CATEGORIES.length;
const STORE = "burp_awards_voter";
/** A number we didn't know yet, kept so we can let them in once an admin adds it. */
const PENDING = "burp_awards_pending_phone";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* storage blocked — the ballot still works for this visit */
  }
}

async function accessToken() {
  try {
    const { data } = await getSupabaseBrowserClient().auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

type Ready = Extract<AwardBallot, { state: "ready" }>;
type Choose = Extract<AwardBallot, { state: "choose" }>;

/**
 * Work out who's here, in order: this device's saved ballot, a signed-in
 * account linked to someone, then a number they left earlier that an admin
 * has since added. Returns the ballot and the token to vote with.
 */
async function recognise(saved: string | null): Promise<{ ballot: AwardBallot; token: string | null }> {
  let ballot = await getAwardBallot(saved, await accessToken());
  if (ballot.state === "ready") {
    const token = ballot.token ?? saved;
    if (ballot.token) write(STORE, ballot.token);
    return { ballot, token };
  }
  if (saved) write(STORE, null); // an admin reset it

  const pending = read(PENDING);
  if (pending) {
    const res = await startAwardBallotByPhone(pending);
    if (res.token) {
      write(STORE, res.token);
      write(PENDING, null);
      ballot = await getAwardBallot(res.token, null);
      if (ballot.state === "ready") return { ballot, token: res.token };
    } else if (res.notFound && !res.waiting) {
      write(PENDING, null); // an admin dismissed it: start again
    }
  }
  return { ballot, token: null };
}

export default function BallotClient() {
  const [ballot, setBallot] = useState<AwardBallot | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  function show(r: { ballot: AwardBallot; token: string | null }) {
    setBallot(r.ballot);
    setToken(r.token);
  }

  function reload(saved: string | null) {
    setBallot(null);
    recognise(saved)
      .then(show)
      .catch(() => setFailed(true));
  }

  useEffect(() => {
    // A private link (?me=…) from an admin moves someone's ballot to this device.
    const url = new URL(window.location.href);
    const fromLink = url.searchParams.get("me");
    if (fromLink) {
      write(STORE, fromLink);
      url.searchParams.delete("me");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    recognise(fromLink ?? read(STORE))
      .then(show)
      .catch(() => setFailed(true));
  }, []);

  if (failed) {
    return <p className="text-center text-stone-mid py-16">Couldn&rsquo;t load the ballot. Please refresh the page.</p>;
  }
  if (!ballot) return <div className="h-[28rem] rounded-[2rem] bg-parchment-soft animate-pulse" aria-label="Loading" />;

  if (ballot.state === "choose") {
    return (
      <Welcome
        ballot={ballot}
        onRecognised={(t) => {
          write(STORE, t);
          write(PENDING, null);
          reload(t);
        }}
        onCheckAgain={() => reload(null)}
      />
    );
  }

  return (
    <Ballot
      initial={ballot}
      token={token}
      onSwitch={() => {
        write(STORE, null);
        write(PENDING, null);
        reload(null);
      }}
    />
  );
}

const card = "bg-white border border-stone-edge rounded-[2rem] shadow-sm overflow-hidden animate-[fadeUp_.35s_ease-out]";
const field =
  "w-full rounded-full border border-stone-edge bg-parchment-soft px-6 py-4 text-lg text-center tracking-wide text-ink placeholder:text-stone-light focus:outline-none focus:border-gold focus:bg-white";
const primary =
  "w-full px-10 py-4 rounded-full bg-ink text-vellum text-xs font-bold uppercase tracking-[0.25em] hover:bg-stone transition-colors disabled:opacity-40";

function CardHeader({ kicker, title, children }: { kicker: string; title: string; children?: React.ReactNode }) {
  return (
    <header className="px-6 sm:px-10 pt-8 sm:pt-10 pb-6 text-center border-b border-parchment-deep bg-gradient-to-b from-gold-wash/60 to-transparent">
      <p className="text-[10px] font-bold tracking-[0.3em] uppercase text-gold-deep mb-3" style={accent}>
        {kicker}
      </p>
      <h2 className="text-3xl sm:text-4xl font-bold text-ink mb-2" style={display}>
        {title}
      </h2>
      {children && <div className="text-stone-mid max-w-sm mx-auto">{children}</div>}
    </header>
  );
}

/** Not recognised yet: sign in (recommended), or phone number, or leave your name. */
function Welcome({
  ballot,
  onRecognised,
  onCheckAgain,
}: {
  ballot: Choose;
  onRecognised: (token: string) => void;
  onCheckAgain: () => void;
}) {
  const [step, setStep] = useState<"start" | "name" | "waiting">(() =>
    ballot.waiting || read(PENDING) ? "waiting" : "start"
  );
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  if (!ballot.open) {
    return (
      <div className={`${card} text-center p-8 sm:p-12`}>
        <h2 className="text-3xl sm:text-4xl font-bold text-ink mb-3" style={display}>
          Voting has closed
        </h2>
        <p className="text-stone-mid max-w-sm mx-auto">Thank you to everyone who voted. See you at the anniversary celebration!</p>
      </div>
    );
  }

  function tryPhone(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    start(async () => {
      const res = await startAwardBallotByPhone(phone);
      if (res.token) return onRecognised(res.token);
      if (res.notFound) {
        if (res.waiting) {
          write(PENDING, phone);
          return setStep("waiting");
        }
        return setStep("name");
      }
      setError(res.error ?? "Something went wrong.");
    });
  }

  function sendName(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    start(async () => {
      const signedInOnly = ballot.signedIn && step === "start";
      const res = await requestAwardMatch({
        name,
        phone: signedInOnly ? null : phone,
        accessToken: await accessToken(),
      });
      if (res.error) return setError(res.error);
      if (!signedInOnly) write(PENDING, phone);
      setStep("waiting");
    });
  }

  if (step === "waiting") {
    return (
      <div className={card}>
        <CardHeader kicker="Almost there" title="Thanks — we’ll confirm it’s you">
          An admin will match you up shortly. Come back to this page later: this phone or browser will remember you, and
          you&rsquo;ll go straight to your ballot.
        </CardHeader>
        <div className="px-6 sm:px-10 py-8 space-y-4 max-w-md mx-auto text-center">
          <button type="button" onClick={onCheckAgain} className={primary} style={accent}>
            Check again
          </button>
          <button
            type="button"
            onClick={() => {
              write(PENDING, null);
              setPhone("");
              setStep("start");
            }}
            className="text-sm text-stone-mid hover:text-ink"
          >
            Try a different number
          </button>
        </div>
      </div>
    );
  }

  if (step === "name") {
    return (
      <form onSubmit={sendName} className={card}>
        <CardHeader kicker="Nearly there" title="What’s your name?">
          We don&rsquo;t have that number yet. Tell us your name and an admin will match you up.
        </CardHeader>
        <div className="px-6 sm:px-10 py-8 space-y-4 max-w-md mx-auto">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="First and last name"
            autoComplete="name"
            autoFocus
            className={field}
          />
          {error && <p className="text-sm text-danger-earthen text-center">{error}</p>}
          <button type="submit" disabled={pending || name.trim().length < 2} className={primary} style={accent}>
            {pending ? "Sending…" : "Send"}
          </button>
          <button
            type="button"
            onClick={() => {
              setError("");
              setStep("start");
            }}
            className="w-full text-sm text-stone-mid hover:text-ink"
          >
            ← Check the number again
          </button>
        </div>
      </form>
    );
  }

  const phoneForm = (
    <form onSubmit={tryPhone} className="space-y-3">
      <input
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        placeholder="Your phone number"
        aria-label="Your phone number"
        className={field}
      />
      <button type="submit" disabled={pending || phone.replace(/\D/g, "").length < 9} className={primary} style={accent}>
        {pending ? "Checking…" : "Continue"}
      </button>
      <p className="text-xs text-stone-light text-center">The one you use for WhatsApp, with or without the country code.</p>
    </form>
  );

  if (ballot.signedIn) {
    // Signed in, but we don't know which member they are yet.
    return (
      <div className={card}>
        <CardHeader kicker="You’re signed in" title="Which member are you?">
          We haven&rsquo;t matched your account to your name yet. Tell us who you are and an admin will confirm it — after
          that you&rsquo;ll go straight to your ballot whenever you&rsquo;re signed in.
        </CardHeader>
        <div className="px-6 sm:px-10 py-8 space-y-6 max-w-md mx-auto">
          <form onSubmit={sendName} className="space-y-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="First and last name"
              autoComplete="name"
              className={field}
            />
            <button type="submit" disabled={pending || name.trim().length < 2} className={primary} style={accent}>
              {pending ? "Sending…" : "Send my name"}
            </button>
          </form>
          <Divider>or, if we have your number</Divider>
          {phoneForm}
          {error && <p className="text-sm text-danger-earthen text-center">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className={card}>
      <CardHeader kicker="Before you vote" title="Let’s find you">
        Nobody sees how you vote — this just makes sure everyone votes once.
      </CardHeader>
      <div className="px-6 sm:px-10 py-8 space-y-6 max-w-md mx-auto">
        <div className="rounded-3xl border border-gold-soft bg-gold-wash/60 p-5 text-center">
          <p className="text-[10px] font-bold tracking-[0.25em] uppercase text-gold-deep mb-2" style={accent}>
            Quickest
          </p>
          <p className="text-sm text-ink mb-4">Have a BURP account? Sign in and go straight to your ballot.</p>
          <Link
            href="/signin?redirect=/awards"
            className="inline-block w-full px-10 py-4 rounded-full bg-ink text-vellum text-xs font-bold uppercase tracking-[0.25em] hover:bg-stone transition-colors"
            style={accent}
          >
            Sign in to vote
          </Link>
        </div>
        <Divider>or use your phone number</Divider>
        {phoneForm}
        {error && <p className="text-sm text-danger-earthen text-center">{error}</p>}
      </div>
    </div>
  );
}

function Divider({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.2em] text-stone-light" style={accent}>
      <span className="flex-1 h-px bg-stone-edge" />
      {children}
      <span className="flex-1 h-px bg-stone-edge" />
    </div>
  );
}

function Ballot({ initial, token, onSwitch }: { initial: Ready; token: string | null; onSwitch: () => void }) {
  const [votes, setVotes] = useState<Record<string, MyAwardVote>>(initial.votes);
  const firstOpen = AWARD_CATEGORIES.findIndex((c) => !initial.votes[c.slug]);
  // Start at the first unvoted award; a finished ballot opens on the summary.
  const [index, setIndex] = useState(firstOpen === -1 ? TOTAL : firstOpen);
  const draftFor = (i: number, v: Record<string, MyAwardVote>) => {
    const saved = AWARD_CATEGORIES[i] && v[AWARD_CATEGORIES[i].slug];
    return { picks: saved ? [saved.nominee_id, ...(saved.partner_id ? [saved.partner_id] : [])] : [], reason: saved?.reason ?? "" };
  };
  const [picks, setPicks] = useState<string[]>(() => draftFor(index, initial.votes).picks);
  const [reason, setReason] = useState(() => draftFor(index, initial.votes).reason);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const topRef = useRef<HTMLDivElement>(null);

  const open = initial.open;
  const award = AWARD_CATEGORIES[index];
  const voted = AWARD_CATEGORIES.filter((c) => votes[c.slug]).length;
  const nameOf = useMemo(() => new Map(initial.nominees.map((n) => [n.id, n.name])), [initial.nominees]);

  // Move to an award, loading whatever was saved for it.
  function go(i: number, v: Record<string, MyAwardVote> = votes) {
    const d = draftFor(i, v);
    setIndex(i);
    setPicks(d.picks);
    setReason(d.reason);
    setQuery("");
    setError("");
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const needed = award?.pair ? 2 : 1;
  const complete = picks.length === needed;

  function toggle(id: string) {
    if (!open) return;
    setError("");
    setPicks((p) => {
      if (p.includes(id)) return p.filter((x) => x !== id);
      if (needed === 1) return [id];
      return p.length < 2 ? [...p, id] : [p[0], id];
    });
  }

  function saveAndNext() {
    if (!award) return;
    if (!open) return go(index + 1);
    if (!complete) {
      setError(award.pair ? "Pick two people — or skip this one." : "Pick someone — or skip this one.");
      return;
    }
    const saved = votes[award.slug];
    const unchanged =
      saved &&
      [saved.nominee_id, saved.partner_id].filter(Boolean).sort().join() === [...picks].sort().join() &&
      (saved.reason ?? "") === reason.trim();
    if (unchanged) return go(index + 1);

    start(async () => {
      const res = await castAwardVote(token, {
        category: award.slug,
        nominee_id: picks[0],
        partner_id: picks[1] ?? null,
        reason,
      });
      if (res.error) return setError(res.error);
      const next = { ...votes, [award.slug]: { nominee_id: picks[0], partner_id: picks[1] ?? null, reason: reason.trim() || null } };
      setVotes(next);
      go(index + 1, next);
    });
  }

  function clear() {
    if (!award || !votes[award.slug]) return setPicks([]);
    start(async () => {
      const res = await clearAwardVote(token, award.slug);
      if (res.error) return setError(res.error);
      setVotes((v) => {
        const next = { ...v };
        delete next[award.slug];
        return next;
      });
      setPicks([]);
      setReason("");
    });
  }

  const filtered = initial.nominees.filter((n) => n.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div ref={topRef} className="scroll-mt-24 space-y-6">
      {!open && (
        <div className="rounded-2xl border border-gold-soft bg-gold-wash px-5 py-4 text-sm text-ink text-center">
          Voting has closed — thank you for taking part! Here&rsquo;s how you voted.
        </div>
      )}

      <div className="flex items-center justify-center gap-2 text-sm text-stone-mid">
        <span>
          Voting as <span className="font-semibold text-ink">{initial.identity}</span>
        </span>
        {initial.identity !== "your BURP account" && (
          <button type="button" onClick={onSwitch} className="text-xs text-stone-light hover:text-ink underline underline-offset-4 ml-1">
            Not you?
          </button>
        )}
      </div>

      {/* Progress */}
      <div className="bg-white/70 border border-stone-edge rounded-3xl p-5 sm:p-6 shadow-sm">
        <div className="flex items-baseline justify-between mb-3">
          <p className="text-[10px] font-bold tracking-[0.25em] uppercase text-stone-mid" style={accent}>
            Your ballot
          </p>
          <p className="text-sm text-stone-mid">
            <span className="font-semibold text-ink">{voted}</span> of {TOTAL} voted
          </p>
        </div>
        <div className="h-1.5 rounded-full bg-parchment-deep overflow-hidden mb-4">
          <div className="h-full bg-gold transition-all duration-500" style={{ width: `${(voted / TOTAL) * 100}%` }} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {AWARD_CATEGORIES.map((c, i) => (
            <button
              key={c.slug}
              onClick={() => go(i)}
              title={c.title}
              aria-label={`${c.title}${votes[c.slug] ? " (voted)" : ""}`}
              aria-current={i === index}
              className={`h-9 w-9 rounded-full text-base flex items-center justify-center transition-all border ${
                i === index
                  ? "border-ink bg-ink scale-110 shadow"
                  : votes[c.slug]
                    ? "border-gold-soft bg-gold-wash"
                    : "border-stone-edge bg-white opacity-60 hover:opacity-100"
              }`}
            >
              <span aria-hidden>{c.emoji}</span>
            </button>
          ))}
          <button
            onClick={() => go(TOTAL)}
            className={`h-9 px-3 rounded-full text-[10px] font-bold uppercase tracking-[0.2em] border transition-all ${
              index === TOTAL ? "border-ink bg-ink text-vellum" : "border-stone-edge bg-white text-stone-mid hover:text-ink"
            }`}
            style={accent}
          >
            Review
          </button>
        </div>
      </div>

      {award ? (
        <section key={award.slug} className="bg-white border border-stone-edge rounded-[2rem] shadow-sm overflow-hidden animate-[fadeUp_.35s_ease-out]">
          <header className="px-6 sm:px-10 pt-8 sm:pt-10 pb-6 text-center border-b border-parchment-deep bg-gradient-to-b from-gold-wash/60 to-transparent">
            <p className="text-[10px] font-bold tracking-[0.3em] uppercase text-gold-deep mb-3" style={accent}>
              Award {index + 1} of {TOTAL}
              {award.pair && " · Pick a pair"}
            </p>
            <div className="text-4xl mb-2" aria-hidden>
              {award.emoji}
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold text-ink leading-tight mb-3" style={display}>
              {award.title}
            </h2>
            {award.blurb && <p className="text-stone-mid max-w-md mx-auto leading-relaxed">{award.blurb}</p>}
            {award.verse && (
              <p className="text-gold-deep italic mt-2" style={display}>
                {award.verse}
              </p>
            )}
          </header>

          <div className="px-5 sm:px-10 py-6 space-y-5">
            {award.pair && (
              <div className="grid grid-cols-2 gap-3">
                {[0, 1].map((slot) => {
                  const id = picks[slot];
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => id && toggle(id)}
                      disabled={!id || !open}
                      className={`rounded-2xl border-2 border-dashed px-3 py-3 text-sm flex items-center gap-2 justify-center min-h-14 ${
                        id ? "border-gold bg-gold-wash text-ink" : "border-stone-edge text-stone-light"
                      }`}
                    >
                      {id ? (
                        <>
                          <Initials name={nameOf.get(id) ?? "?"} size="sm" />
                          <span className="font-semibold truncate">{nameOf.get(id)}</span>
                          {open && <span className="text-stone-light" aria-label="Remove">×</span>}
                        </>
                      ) : slot === 0 ? (
                        "First person"
                      ) : (
                        "Second person"
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {initial.nominees.length > 8 && (
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search names…"
                className="w-full rounded-full border border-stone-edge bg-parchment-soft px-5 py-3 text-sm text-ink placeholder:text-stone-light focus:outline-none focus:border-gold focus:bg-white"
              />
            )}

            {initial.nominees.length === 0 ? (
              <p className="text-center text-stone-mid py-8">The nominee list isn&rsquo;t ready yet — check back soon.</p>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:max-h-[26rem] sm:overflow-y-auto sm:pr-1 sm:-mr-1">
                {filtered.map((n) => (
                  <NomineeButton key={n.id} nominee={n} selected={picks.includes(n.id)} disabled={!open} onClick={() => toggle(n.id)} />
                ))}
                {filtered.length === 0 && <li className="col-span-full text-center text-sm text-stone-light py-6">No one matches “{query}”.</li>}
              </ul>
            )}

            {complete && (
              <label className="block">
                <span className="block text-xs font-semibold text-stone-mid mb-1.5">
                  Why them? <span className="font-normal text-stone-light">— optional, may be read out anonymously on the night</span>
                </span>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value.slice(0, AWARD_REASON_MAX))}
                  disabled={!open}
                  rows={2}
                  placeholder="One line is plenty"
                  className="w-full rounded-2xl border border-stone-edge bg-parchment-soft px-4 py-3 text-sm text-ink placeholder:text-stone-light focus:outline-none focus:border-gold focus:bg-white resize-none"
                />
                <span className="block text-right text-[11px] text-stone-light">
                  {reason.length}/{AWARD_REASON_MAX}
                </span>
              </label>
            )}

            {error && <p className="text-sm text-danger-earthen text-center">{error}</p>}
          </div>

          <footer className="px-5 sm:px-10 pb-8 flex items-center gap-3">
            <button
              type="button"
              onClick={() => go(index - 1)}
              disabled={index === 0 || pending}
              className="px-5 py-3 rounded-full text-sm font-semibold text-stone-mid hover:text-ink disabled:opacity-30"
            >
              ← Back
            </button>
            {open && (picks.length > 0 || votes[award.slug]) && (
              <button type="button" onClick={clear} disabled={pending} className="text-xs text-stone-light hover:text-danger-earthen underline-offset-4 hover:underline">
                Clear
              </button>
            )}
            <div className="flex-1" />
            {open && !complete && (
              <button type="button" onClick={() => go(index + 1)} className="px-4 py-3 text-sm text-stone-mid hover:text-ink">
                Skip
              </button>
            )}
            <button
              type="button"
              onClick={saveAndNext}
              disabled={pending || (open && !complete)}
              className="px-7 py-3.5 rounded-full bg-ink text-vellum text-[11px] font-bold uppercase tracking-[0.22em] hover:bg-stone transition-colors disabled:opacity-40"
              style={accent}
            >
              {pending ? "Saving…" : !open ? "Next →" : index === TOTAL - 1 ? "Save & review" : "Save & next →"}
            </button>
          </footer>
        </section>
      ) : (
        <Summary votes={votes} nameOf={nameOf} open={open} onEdit={go} />
      )}
    </div>
  );
}

function NomineeButton({
  nominee,
  selected,
  disabled,
  onClick,
}: {
  nominee: AwardNominee;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled && !selected}
        aria-pressed={selected}
        className={`w-full flex items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-all ${
          selected
            ? "border-gold bg-gold-wash ring-2 ring-gold/40 shadow-sm"
            : "border-stone-edge bg-white hover:border-gold-soft hover:bg-parchment-soft disabled:opacity-50 disabled:hover:bg-white"
        }`}
      >
        <Initials name={nominee.name} />
        <span className={`flex-1 truncate text-sm ${selected ? "font-semibold text-ink" : "text-ink"}`}>{nominee.name}</span>
        <span
          aria-hidden
          className={`h-6 w-6 rounded-full flex items-center justify-center text-xs transition-all ${
            selected ? "bg-gold text-white scale-100" : "border border-stone-edge scale-90"
          }`}
        >
          {selected && "✓"}
        </span>
      </button>
    </li>
  );
}

function Summary({
  votes,
  nameOf,
  open,
  onEdit,
}: {
  votes: Record<string, MyAwardVote>;
  nameOf: Map<string, string>;
  open: boolean;
  onEdit: (i: number) => void;
}) {
  const voted = AWARD_CATEGORIES.filter((c) => votes[c.slug]).length;
  const done = voted === TOTAL;

  return (
    <section className="bg-white border border-stone-edge rounded-[2rem] shadow-sm overflow-hidden animate-[fadeUp_.35s_ease-out]">
      <header className="px-6 sm:px-10 pt-10 pb-6 text-center" style={{ background: "#14233A" }}>
        <div className="text-4xl mb-3" aria-hidden>
          {done ? "🏆" : "📝"}
        </div>
        <h2 className="text-3xl sm:text-4xl font-bold text-vellum mb-2" style={display}>
          {done ? "Your ballot is in" : `${voted} of ${TOTAL} awards voted`}
        </h2>
        <p className="text-sm text-[#a9b3c2] max-w-sm mx-auto">
          {!open
            ? "Voting has closed. See you at the anniversary celebration!"
            : done
              ? "Thank you! You can change any vote until voting closes. See you on the night."
              : "Every vote is saved as you go. Tap any award to fill it in or change it."}
        </p>
      </header>
      <ul className="divide-y divide-parchment-deep">
        {AWARD_CATEGORIES.map((c, i) => {
          const v = votes[c.slug];
          const names = v ? [v.nominee_id, v.partner_id].filter(Boolean).map((id) => nameOf.get(id!) ?? "Someone") : [];
          return (
            <li key={c.slug}>
              <button
                type="button"
                onClick={() => onEdit(i)}
                className="w-full flex items-center gap-4 px-5 sm:px-8 py-4 text-left hover:bg-parchment-soft transition-colors"
              >
                <span className="text-2xl w-8 text-center" aria-hidden>
                  {c.emoji}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold text-ink truncate" style={display}>
                    {c.title}
                  </span>
                  <span className={`block text-sm truncate ${v ? "text-gold-deep" : "text-stone-light italic"}`}>
                    {v ? names.join(" & ") : "Not voted yet"}
                  </span>
                </span>
                <span className="text-xs text-stone-light">{open ? (v ? "Change" : "Vote") : "View"} →</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
