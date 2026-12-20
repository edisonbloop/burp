"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import { clearAwardChoice, getAwardBallot, nominateForAward, voteForFinalist } from "@/lib/awards-actions";
import {
  AWARD_CATEGORIES,
  AWARD_NAME_MAX,
  AWARD_REASON_MAX,
  type AwardBallot,
  type AwardPhase,
  type AwardSuggestion,
  type MyAwardVote,
  type MyFinalistVote,
} from "@/types/awards";
import Initials from "./Initials";

const accent = { fontFamily: "var(--font-accent)" };
const display = { fontFamily: "var(--font-display)" };
const TOTAL = AWARD_CATEGORIES.length;

async function token() {
  const { data } = await getSupabaseBrowserClient().auth.getSession();
  return data.session?.access_token ?? null;
}

type Ready = Extract<AwardBallot, { signedIn: true }>;

export default function BallotClient() {
  const [ballot, setBallot] = useState<AwardBallot | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    token()
      .then(getAwardBallot)
      .then((b) => !cancelled && setBallot(b))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  if (failed) {
    return <p className="text-center text-stone-mid py-16">Couldn&rsquo;t load the ballot. Please refresh the page.</p>;
  }
  if (!ballot) return <div className="h-[28rem] rounded-[2rem] bg-parchment-soft animate-pulse" aria-label="Loading" />;

  if (!ballot.signedIn) {
    return (
      <div className="text-center bg-white/70 border border-stone-edge rounded-[2rem] p-8 sm:p-12 shadow-sm">
        <h2 className="text-3xl sm:text-4xl font-bold text-ink mb-3" style={display}>
          {ballot.phase === "nominating" ? "Sign in to nominate" : ballot.phase === "voting" ? "Sign in to vote" : "Voting has closed"}
        </h2>
        <p className="text-stone-mid max-w-sm mx-auto mb-8">
          {ballot.phase === "nominating"
            ? "Nominations are open! BURP members nominate first, then vote on the shortlist. Nobody else sees who you nominate. New here? Creating an account takes a minute."
            : ballot.phase === "voting"
              ? "Voting is for BURP members, one ballot each. Nobody else sees who you voted for. New here? Creating an account takes a minute."
              : "Thank you to everyone who took part. Winners are revealed on the night."}
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center max-w-md mx-auto">
          <Link
            href="/signin?redirect=/awards"
            className="flex-1 flex items-center justify-center whitespace-nowrap px-6 py-4 rounded-full bg-ink text-vellum text-xs font-bold uppercase tracking-[0.2em] hover:bg-stone transition-colors"
            style={accent}
          >
            Sign in
          </Link>
          <Link
            href="/signin?mode=signup&redirect=/awards"
            className="flex-1 flex items-center justify-center whitespace-nowrap px-6 py-4 rounded-full border border-ink text-ink text-xs font-bold uppercase tracking-[0.2em] hover:bg-parchment-soft transition-colors"
            style={accent}
          >
            Create an account
          </Link>
        </div>
        <p className="text-xs text-stone-light mt-6">You&rsquo;ll come straight back here.</p>
      </div>
    );
  }

  return <Ballot initial={ballot} />;
}

function Ballot({ initial }: { initial: Ready }) {
  const nominating = initial.phase === "nominating";
  const closed = initial.phase === "closed";
  const verb = nominating ? "nominated" : "voted";
  const [noms, setNoms] = useState<Record<string, MyAwardVote>>(initial.nominations);
  const [votes, setVotes] = useState<Record<string, MyFinalistVote>>(initial.votes);
  const has = (slug: string, n = noms, v = votes) => (nominating ? !!n[slug] : !!v[slug]);

  const firstOpen = AWARD_CATEGORIES.findIndex((c) => !has(c.slug));
  // Start at the first award not done yet; a finished ballot (or a closed one) opens on the summary.
  const [index, setIndex] = useState(closed || firstOpen === -1 ? TOTAL : firstOpen);
  const draftFor = (i: number, n: Record<string, MyAwardVote>, v: Record<string, MyFinalistVote>) => {
    const slug = AWARD_CATEGORIES[i]?.slug;
    const nom = slug ? n[slug] : undefined;
    const vote = slug ? v[slug] : undefined;
    return {
      names: [nom?.nominee ?? "", nom?.partner ?? ""],
      finalistId: vote?.finalistId ?? "",
      reason: (nominating ? nom?.reason : vote?.reason) ?? "",
    };
  };
  const [names, setNames] = useState<string[]>(() => draftFor(index, initial.nominations, initial.votes).names);
  const [finalistId, setFinalistId] = useState(() => draftFor(index, initial.nominations, initial.votes).finalistId);
  const [reason, setReason] = useState(() => draftFor(index, initial.nominations, initial.votes).reason);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const topRef = useRef<HTMLDivElement>(null);

  const open = !closed;
  const award = AWARD_CATEGORIES[index];
  const doneCount = AWARD_CATEGORIES.filter((c) => has(c.slug)).length;
  const finalists = award ? initial.finalists[award.slug] ?? [] : [];

  // Move to an award, loading whatever was saved for it.
  function go(i: number, n = noms, v = votes) {
    const d = draftFor(i, n, v);
    setIndex(i);
    setNames(d.names);
    setFinalistId(d.finalistId);
    setReason(d.reason);
    setError("");
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const needed = award?.pair ? 2 : 1;
  const typed = names.slice(0, needed).map((n) => n.trim().replace(/\s+/g, " "));
  const sameKey = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]/g, "") === b.toLowerCase().replace(/[^a-z0-9]/g, "");
  const complete = nominating
    ? typed.every((n) => n.replace(/[^a-zA-Z0-9]/g, "").length >= 2) && !(needed === 2 && sameKey(typed[0], typed[1]))
    : !!finalistId && finalists.some((f) => f.id === finalistId);
  const started = nominating ? typed.some((n) => n.length > 0) : !!finalistId;

  function setName(slot: number, value: string) {
    setError("");
    setNames((n) => n.map((x, i) => (i === slot ? value.slice(0, AWARD_NAME_MAX) : x)));
  }

  function saveAndNext() {
    if (!award) return;
    if (!open) return go(index + 1);
    if (!complete) {
      setError(
        !nominating
          ? "Pick someone — or skip this one."
          : award.pair && typed[0] && typed[1] && sameKey(typed[0], typed[1])
            ? "Type two different people."
            : award.pair
              ? "Type both names — or skip this one."
              : "Type a name — or skip this one."
      );
      return;
    }

    if (nominating) {
      const saved = noms[award.slug];
      const unchanged =
        saved &&
        [saved.nominee, saved.partner].filter(Boolean).map((n) => n!.toLowerCase()).sort().join() ===
          typed.map((n) => n.toLowerCase()).sort().join() &&
        (saved.reason ?? "") === reason.trim();
      if (unchanged) return go(index + 1);
      start(async () => {
        const res = await nominateForAward(await token(), { category: award.slug, nominee: typed[0], partner: typed[1] ?? null, reason });
        if (res.error) return setError(res.error);
        const next = { ...noms, [award.slug]: { nominee: typed[0], partner: typed[1] ?? null, reason: reason.trim() || null } };
        setNoms(next);
        go(index + 1, next);
      });
    } else {
      const saved = votes[award.slug];
      if (saved && saved.finalistId === finalistId && (saved.reason ?? "") === reason.trim()) return go(index + 1);
      start(async () => {
        const res = await voteForFinalist(await token(), { category: award.slug, finalistId, reason });
        if (res.error) return setError(res.error);
        const next = { ...votes, [award.slug]: { finalistId, reason: reason.trim() || null } };
        setVotes(next);
        go(index + 1, noms, next);
      });
    }
  }

  function clear() {
    if (!award) return;
    if (!has(award.slug)) {
      setNames(["", ""]);
      setFinalistId("");
      return;
    }
    start(async () => {
      const res = await clearAwardChoice(await token(), award.slug);
      if (res.error) return setError(res.error);
      if (nominating) {
        setNoms((v) => {
          const next = { ...v };
          delete next[award.slug];
          return next;
        });
      } else {
        setVotes((v) => {
          const next = { ...v };
          delete next[award.slug];
          return next;
        });
      }
      setNames(["", ""]);
      setFinalistId("");
      setReason("");
    });
  }

  return (
    <div ref={topRef} className="scroll-mt-24 space-y-6">
      {closed && (
        <div className="rounded-2xl border border-gold-soft bg-gold-wash px-5 py-4 text-sm text-ink text-center">
          Voting has closed — thank you for taking part! Winners are revealed on the night.
        </div>
      )}

      {/* Progress */}
      <div className="bg-white/70 border border-stone-edge rounded-3xl p-5 sm:p-6 shadow-sm">
        <div className="flex items-baseline justify-between mb-3">
          <p className="text-[10px] font-bold tracking-[0.25em] uppercase text-stone-mid" style={accent}>
            {nominating ? "Your nominations" : "Your ballot"}
          </p>
          <p className="text-sm text-stone-mid">
            <span className="font-semibold text-ink">{doneCount}</span> of {TOTAL} {verb}
          </p>
        </div>
        <div className="h-1.5 rounded-full bg-parchment-deep overflow-hidden mb-4">
          <div className="h-full bg-gold transition-all duration-500" style={{ width: `${(doneCount / TOTAL) * 100}%` }} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {AWARD_CATEGORIES.map((c, i) => (
            <button
              key={c.slug}
              onClick={() => go(i)}
              title={c.title}
              aria-label={`${c.title}${has(c.slug) ? ` (${verb})` : ""}`}
              aria-current={i === index}
              className={`h-9 w-9 rounded-full text-base flex items-center justify-center transition-all border ${
                i === index
                  ? "border-ink bg-ink scale-110 shadow"
                  : has(c.slug)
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
              {award.pair && (nominating ? " · Name a pair" : " · Pick a pair")}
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
            {nominating ? (
              <div className={award.pair ? "grid sm:grid-cols-2 gap-3" : ""}>
                {Array.from({ length: needed }, (_, slot) => (
                  <NameField
                    key={`${award.slug}-${slot}`}
                    label={award.pair ? (slot === 0 ? "First person" : "Second person") : "Who would you nominate?"}
                    value={names[slot] ?? ""}
                    onChange={(v) => setName(slot, v)}
                    suggestions={initial.suggestions}
                    disabled={!open}
                    autoFocus={slot === 0 && !names[0]}
                  />
                ))}
              </div>
            ) : finalists.length === 0 ? (
              <p className="text-center text-stone-mid py-6">There are no finalists for this award.</p>
            ) : (
              <div>
                <p className="text-xs font-semibold text-stone-mid mb-2">
                  {closed ? "The finalists" : `The finalists — pick ${award.pair ? "one pair" : "one"}`}
                </p>
                <ul className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={`${award.title} finalists`}>
                  {finalists.map((f) => {
                    const selected = f.id === finalistId;
                    return (
                      <li key={f.id}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={!open}
                          onClick={() => {
                            setError("");
                            setFinalistId(f.id);
                          }}
                          className={`w-full flex items-center gap-3 rounded-2xl border-2 px-4 py-3.5 text-left transition-all ${
                            selected ? "border-gold bg-gold-wash shadow-sm" : "border-stone-edge bg-white hover:border-gold-soft"
                          } disabled:cursor-default`}
                        >
                          <span className="flex -space-x-2">
                            {f.names.map((n) => (
                              <Initials key={n} name={n} size="sm" />
                            ))}
                          </span>
                          <span className="flex-1 font-semibold text-ink leading-snug">{f.names.join(" & ")}</span>
                          <span
                            className={`h-5 w-5 rounded-full border-2 flex items-center justify-center ${selected ? "border-gold bg-gold" : "border-stone-edge"}`}
                            aria-hidden
                          >
                            {selected && <span className="h-2 w-2 rounded-full bg-white" />}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {complete && open && (
              <label className="block">
                <span className="block text-xs font-semibold text-stone-mid mb-1.5">
                  Why them? <span className="font-normal text-stone-light">— optional, may be read out anonymously on the night</span>
                </span>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value.slice(0, AWARD_REASON_MAX))}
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
            {open && (started || has(award.slug)) && (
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
        <Summary
          phase={initial.phase}
          chosen={(slug) => {
            if (nominating) {
              const n = noms[slug];
              return n ? [n.nominee, n.partner].filter(Boolean).join(" & ") : null;
            }
            const v = votes[slug];
            const f = v && initial.finalists[slug]?.find((x) => x.id === v.finalistId);
            return f ? f.names.join(" & ") : null;
          }}
          onEdit={go}
        />
      )}
    </div>
  );
}

/**
 * A name box that suggests as you type: members (people with a BURP account)
 * first, then names others have typed. Any name can be typed in.
 */
function NameField({
  label,
  value,
  onChange,
  suggestions,
  disabled,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  suggestions: AwardSuggestion[];
  disabled: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);

  const q = value.trim().toLowerCase();
  const matches = q
    ? suggestions
        .filter((s) => {
          const n = s.name.toLowerCase();
          return n.startsWith(q) || n.split(/\s+/).some((w) => w.startsWith(q)) || (q.length >= 3 && n.includes(q));
        })
        .filter((s) => s.name.toLowerCase() !== q)
        .slice(0, 6)
    : [];
  const showList = focused && matches.length > 0 && !disabled;

  function pick(name: string) {
    onChange(name);
    setActive(0);
    setFocused(false);
  }

  return (
    <div className="relative">
      <label htmlFor={id} className="block text-xs font-semibold text-stone-mid mb-1.5">
        {label}
      </label>
      <div className="relative">
        {value.trim() && (
          <span className="absolute left-3 top-1/2 -translate-y-1/2">
            <Initials name={value} size="sm" />
          </span>
        )}
        <input
          id={id}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setActive(0);
            setFocused(true);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (!showList) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => (a + 1) % matches.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => (a - 1 + matches.length) % matches.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              pick(matches[active].name);
            } else if (e.key === "Escape") {
              setFocused(false);
            }
          }}
          disabled={disabled}
          autoFocus={autoFocus}
          autoComplete="off"
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          placeholder="Start typing a name…"
          className={`w-full rounded-2xl border border-stone-edge bg-parchment-soft py-3.5 pr-4 text-base text-ink placeholder:text-stone-light focus:outline-none focus:border-gold focus:bg-white disabled:opacity-60 ${
            value.trim() ? "pl-11" : "pl-4"
          }`}
        />
      </div>
      {showList && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute z-20 left-0 right-0 mt-1.5 rounded-2xl border border-stone-edge bg-white shadow-lg overflow-hidden"
        >
          {matches.map((s, i) => (
            <li key={s.name} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(s.name)}
                onMouseEnter={() => setActive(i)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-left text-sm ${i === active ? "bg-gold-wash" : "bg-white"}`}
              >
                <Initials name={s.name} size="sm" />
                <span className="flex-1 truncate text-ink">{s.name}</span>
                {s.member && <span className="text-[10px] uppercase tracking-wider text-gold-deep">Member</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Summary({
  phase,
  chosen,
  onEdit,
}: {
  phase: AwardPhase;
  chosen: (slug: string) => string | null;
  onEdit: (i: number) => void;
}) {
  const nominating = phase === "nominating";
  const closed = phase === "closed";
  const verb = nominating ? "nominated" : "voted";
  const count = AWARD_CATEGORIES.filter((c) => chosen(c.slug)).length;
  const done = count === TOTAL;

  return (
    <section className="bg-white border border-stone-edge rounded-[2rem] shadow-sm overflow-hidden animate-[fadeUp_.35s_ease-out]">
      <header className="px-6 sm:px-10 pt-10 pb-6 text-center" style={{ background: "#14233A" }}>
        <div className="text-4xl mb-3" aria-hidden>
          {done ? "🏆" : "📝"}
        </div>
        <h2 className="text-3xl sm:text-4xl font-bold text-vellum mb-2" style={display}>
          {done ? (nominating ? "Your nominations are in" : "Your ballot is in") : `${count} of ${TOTAL} awards ${verb}`}
        </h2>
        <p className="text-sm text-[#a9b3c2] max-w-sm mx-auto">
          {closed
            ? "Voting has closed. See you at the anniversary celebration!"
            : nominating
              ? done
                ? "Thank you! You can change any nomination until nominations close. Then the most-nominated go to a vote."
                : "Every nomination is saved as you go. Tap any award to fill it in or change it."
              : done
                ? "Thank you! You can change any vote until voting closes. See you on the night."
                : "Every vote is saved as you go. Tap any award to fill it in or change it."}
        </p>
      </header>
      <ul className="divide-y divide-parchment-deep">
        {AWARD_CATEGORIES.map((c, i) => {
          const name = chosen(c.slug);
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
                  <span className={`block text-sm truncate ${name ? "text-gold-deep" : "text-stone-light italic"}`}>
                    {name ?? (nominating ? "Not nominated yet" : "Not voted yet")}
                  </span>
                </span>
                <span className="text-xs text-stone-light">
                  {closed ? "View" : name ? "Change" : nominating ? "Nominate" : "Vote"} →
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
