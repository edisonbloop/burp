"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  adminAddFinalist,
  adminMergeAwardName,
  adminRemoveFinalist,
  adminSetAwardPhase,
  adminShortlistTop,
  adminUnmergeAwardName,
} from "@/lib/awards-actions";
import {
  AWARD_BY_SLUG,
  type AdminAwardName,
  type AdminAwards,
  type AwardFinalist,
  type AwardPhase,
  type AwardResult,
} from "@/types/awards";

const accent = { fontFamily: "var(--font-accent)" };
const display = { fontFamily: "var(--font-display)" };
const btn = "px-4 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50";
const quiet = `${btn} border border-stone-edge bg-white text-ink hover:bg-parchment-soft`;
const strong = `${btn} bg-ink text-vellum hover:bg-stone`;

const STAGES: { phase: AwardPhase | "shortlist"; label: string }[] = [
  { phase: "nominating", label: "Nominations" },
  { phase: "shortlist", label: "Shortlist" },
  { phase: "voting", label: "Voting" },
  { phase: "closed", label: "Closed" },
];

const sameNames = (a: string[], b: string[]) =>
  a.map((n) => n.toLowerCase().replace(/[^a-z0-9]/g, "")).sort().join("+") ===
  b.map((n) => n.toLowerCase().replace(/[^a-z0-9]/g, "")).sort().join("+");

/** BURP Awards: nominations → shortlist → voting → reveal. */
export default function AdminAwardsPanel({ awards }: { awards: AdminAwards }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [showNames, setShowNames] = useState(false);
  const [topN, setTopN] = useState(4);

  const { phase } = awards;
  const finalistCount = Object.values(awards.finalists).reduce((s, f) => s + f.length, 0);
  const nameByKey = new Map(awards.names.map((n) => [n.key, n]));
  const flagged = awards.names.filter((n) => n.similar.length > 0);
  const stageIndex = phase === "nominating" ? (finalistCount ? 1 : 0) : phase === "voting" ? 2 : 3;

  function act(fn: () => Promise<{ error?: string; message?: string }>) {
    setError("");
    setMessage("");
    start(async () => {
      const res = await fn();
      if (res.error) setError(res.error);
      else {
        if (res.message) setMessage(res.message);
        router.refresh();
      }
    });
  }

  function setPhase(next: AwardPhase, ask: string) {
    if (confirm(ask)) act(() => adminSetAwardPhase(next));
  }

  function merge(from: AdminAwardName, intoKey: string) {
    const into = nameByKey.get(intoKey);
    if (!into || !confirm(`Count every nomination for “${from.name}” as one for “${into.name}”? You can undo this.`)) return;
    act(() => adminMergeAwardName(from.key, intoKey));
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/awards`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  }

  return (
    <div className={`space-y-6 ${pending ? "opacity-70" : ""}`}>
      {/* Stages */}
      <ol className="grid grid-cols-4 gap-2">
        {STAGES.map((s, i) => (
          <li
            key={s.phase}
            className={`rounded-xl border px-3 py-2.5 text-center ${
              i === stageIndex ? "border-ink bg-ink text-vellum" : i < stageIndex ? "border-gold-soft bg-gold-wash text-ink" : "border-stone-edge bg-white text-stone-light"
            }`}
          >
            <span className="block text-[10px] font-bold uppercase tracking-widest" style={accent}>
              {i < stageIndex ? "✓ " : `${i + 1}. `}
              {s.label}
            </span>
          </li>
        ))}
      </ol>

      <div className="flex flex-col lg:flex-row lg:items-center gap-4 justify-between">
        <div className="flex flex-wrap gap-3">
          {[
            [awards.nominatorCount, "Members nominated"],
            [finalistCount, "Finalists"],
            [awards.voterCount, "Members voted"],
          ].map(([n, label]) => (
            <div key={label as string} className="rounded-2xl border border-stone-edge bg-white px-5 py-3">
              <div className="text-2xl font-bold text-ink" style={display}>{n}</div>
              <div className="text-[10px] font-bold tracking-widest uppercase text-stone-light" style={accent}>{label}</div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={copyLink} className={quiet}>
            {copied ? "Copied ✓" : "Copy awards link"}
          </button>
          {phase === "nominating" && (
            <>
              <span className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    if (
                      !finalistCount ||
                      confirm("Rebuild every shortlist from the nominations? Finalists you added or removed by hand will be replaced.")
                    )
                      act(() => adminShortlistTop(topN));
                  }}
                  disabled={pending || awards.nominatorCount === 0}
                  className={quiet}
                >
                  Shortlist the top
                </button>
                <select value={topN} onChange={(e) => setTopN(Number(e.target.value))} className="px-2 py-2.5 rounded-xl border border-stone-edge bg-white text-sm" aria-label="How many finalists per award">
                  {[3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </span>
              <button
                onClick={() =>
                  setPhase("voting", "Close nominations and open voting? Members will pick from the shortlists. Check every award has finalists first.")
                }
                disabled={pending || finalistCount === 0}
                className={strong}
              >
                Open voting →
              </button>
            </>
          )}
          {phase === "voting" && (
            <>
              <button onClick={() => setPhase("nominating", "Go back to nominations? Voting pauses; votes cast so far are kept.")} disabled={pending} className={quiet}>
                ← Back to nominations
              </button>
              <button onClick={() => setPhase("closed", "Close voting? Members won't be able to vote or change votes.")} disabled={pending} className={strong}>
                Close voting
              </button>
            </>
          )}
          {phase === "closed" && (
            <button onClick={() => setPhase("voting", "Reopen voting?")} disabled={pending} className={quiet}>
              Reopen voting
            </button>
          )}
          <Link href="/awards/reveal" target="_blank" className={`${btn} bg-[#14233A] text-[#E8C9A0] hover:opacity-90`}>
            🏆 Open the reveal
          </Link>
        </div>
      </div>

      {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">{error}</p>}
      {message && <p className="text-sm text-gold-deep bg-gold-wash/50 border border-gold-soft rounded-xl px-4 py-3">{message}</p>}

      <p className="text-sm text-stone-mid leading-relaxed">
        {phase === "nominating" ? (
          <>
            <strong>How it works:</strong> members nominate by typing names (account names are suggested first). When nominations
            are in, tidy spelling variants under &ldquo;Names nominated&rdquo;, press <strong>Shortlist the top</strong>, adjust any award
            by hand, then <strong>Open voting</strong>. Members then pick one finalist per award.
          </>
        ) : (
          <>Members are picking one finalist per award. Results are for admins only — keep them off the projector until the reveal.</>
        )}
      </p>

      {/* Spelling variants */}
      <section className={`rounded-2xl border bg-white ${flagged.length ? "border-amber-300" : "border-stone-edge"}`}>
        <button onClick={() => setShowNames((v) => !v)} className="w-full flex items-center justify-between px-5 py-4 text-left">
          <span className="font-bold text-ink text-lg" style={display}>
            Names nominated
            <span className="ml-3 text-sm font-normal text-stone-mid" style={{ fontFamily: "var(--font-sans)" }}>
              {awards.names.length} different
              {flagged.length > 0 && <span className="ml-2 text-amber-700 font-semibold">· {flagged.length} might be the same person as another</span>}
            </span>
          </span>
          <span className="text-stone-light">{showNames ? "▴" : "▾"}</span>
        </button>
        {showNames && (
          <ul className="divide-y divide-parchment-deep border-t border-parchment-deep">
            {awards.names.length === 0 && <li className="px-5 py-6 text-center text-sm text-stone-light">No nominations yet.</li>}
            {awards.names.map((n) => (
              <li key={n.key} className={`px-5 py-3 text-sm ${n.similar.length ? "bg-amber-50/50" : ""}`}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-ink">{n.name}</span>
                  <span className="text-xs text-stone-light">
                    {n.votes} nomination{n.votes === 1 ? "" : "s"}
                  </span>
                  {n.spellings.length > 1 && <span className="text-xs text-stone-mid">typed as {n.spellings.map((x) => `“${x}”`).join(", ")}</span>}
                  <select
                    value=""
                    onChange={(e) => merge(n, e.target.value)}
                    disabled={pending}
                    className="ml-auto px-3 py-1.5 rounded-full border border-stone-edge bg-white text-xs text-stone-mid"
                    aria-label={`Merge ${n.name} into another name`}
                  >
                    <option value="">Same person as…</option>
                    {n.similar.length > 0 && (
                      <optgroup label="Looks similar">
                        {n.similar.map((k) => (
                          <option key={k} value={k}>{nameByKey.get(k)?.name}</option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Everyone">
                      {awards.names
                        .filter((o) => o.key !== n.key)
                        .map((o) => (
                          <option key={o.key} value={o.key}>{o.name}</option>
                        ))}
                    </optgroup>
                  </select>
                </div>
                {n.mergedFrom.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-stone-mid">
                    Merged in:
                    {n.mergedFrom.map((k) => (
                      <button
                        key={k}
                        onClick={() => act(() => adminUnmergeAwardName(k))}
                        disabled={pending}
                        className="rounded-full border border-stone-edge px-2 py-0.5 hover:border-red-300 hover:text-red-700"
                        title="Undo this merge"
                      >
                        {k} ×
                      </button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {awards.nominations.map((noms) => (
          <AwardCard
            key={noms.slug}
            nominations={noms}
            finalists={awards.finalists[noms.slug] ?? []}
            results={awards.results.find((r) => r.slug === noms.slug)}
            phase={phase}
            pending={pending}
            act={act}
          />
        ))}
      </div>
    </div>
  );
}

function AwardCard({
  nominations,
  finalists,
  results,
  phase,
  pending,
  act,
}: {
  nominations: AwardResult;
  finalists: AwardFinalist[];
  results: AwardResult | undefined;
  phase: AwardPhase;
  pending: boolean;
  act: (fn: () => Promise<{ error?: string; message?: string }>) => void;
}) {
  const award = AWARD_BY_SLUG.get(nominations.slug)!;
  const [showAll, setShowAll] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(["", ""]);
  const voting = phase !== "nominating";
  const top = (voting ? results?.standings[0]?.votes : nominations.standings[0]?.votes) ?? 0;
  const tied = voting && (results?.standings.filter((s) => s.votes === top && top > 0).length ?? 0) > 1;

  function remove(f: AwardFinalist) {
    const ask = voting
      ? `Remove ${f.names.join(" & ")} from the shortlist? Any votes for them will be lost.`
      : `Remove ${f.names.join(" & ")} from the shortlist?`;
    if (confirm(ask)) act(() => adminRemoveFinalist(f.id));
  }

  return (
    <section className="rounded-2xl border border-stone-edge bg-white p-5">
      <header className="flex items-start gap-3 mb-4">
        <span className="text-2xl" aria-hidden>{award.emoji}</span>
        <div className="flex-1 min-w-0">
          <h3 className="font-bold text-ink text-lg leading-tight" style={display}>{award.title}</h3>
          <p className="text-xs text-stone-light">
            {nominations.totalVotes} nomination{nominations.totalVotes === 1 ? "" : "s"}
            {voting && ` · ${results?.totalVotes ?? 0} vote${results?.totalVotes === 1 ? "" : "s"}`}
            {tied && <span className="ml-2 text-amber-700 font-semibold">· Tie for first</span>}
          </p>
        </div>
      </header>

      {/* Shortlist (with votes once voting is open) */}
      <p className="text-[10px] font-bold uppercase tracking-widest text-stone-light mb-2" style={accent}>
        Shortlist {finalists.length > 0 && `(${finalists.length})`}
      </p>
      {finalists.length === 0 ? (
        <p className="text-sm text-stone-light italic mb-3">No finalists yet.</p>
      ) : (
        <ol className="space-y-2 mb-3">
          {(voting ? results?.standings ?? [] : finalists.map((f) => ({ key: f.id, names: f.names, votes: 0, reasons: [] as string[] }))).map((s) => {
            const f = finalists.find((x) => x.id === s.key)!;
            return (
              <li key={s.key}>
                <div className="flex items-center gap-2 text-sm">
                  <span className={`flex-1 truncate ${voting && s.votes === top && top > 0 ? "font-semibold text-ink" : "text-ink"}`}>
                    {voting && s.votes === top && top > 0 ? "🏆 " : ""}
                    {s.names.join(" & ")}
                  </span>
                  {voting && <span className="text-stone-mid tabular-nums">{s.votes}</span>}
                  {phase !== "closed" && f && (
                    <button onClick={() => remove(f)} disabled={pending} className="text-stone-light hover:text-red-600 px-1" aria-label={`Remove ${s.names.join(" & ")}`}>
                      ×
                    </button>
                  )}
                </div>
                {voting && top > 0 && (
                  <div className="h-1.5 mt-1 rounded-full bg-parchment-deep overflow-hidden">
                    <div className={`h-full ${s.votes === top ? "bg-gold" : "bg-stone-light"}`} style={{ width: `${(s.votes / top) * 100}%` }} />
                  </div>
                )}
                {showAll && s.reasons.length > 0 && (
                  <ul className="mt-2 mb-3 space-y-1">
                    {s.reasons.map((reason, j) => (
                      <li key={j} className="text-xs text-stone-mid italic pl-3 border-l-2 border-gold-soft">“{reason}”</li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {phase !== "closed" &&
        (adding ? (
          <form
            className="flex flex-wrap gap-2 mb-3"
            onSubmit={(e) => {
              e.preventDefault();
              act(() => adminAddFinalist(award.slug, award.pair ? draft : [draft[0]]));
              setDraft(["", ""]);
              setAdding(false);
            }}
          >
            {(award.pair ? [0, 1] : [0]).map((i) => (
              <input
                key={i}
                value={draft[i]}
                onChange={(e) => setDraft((d) => d.map((x, j) => (j === i ? e.target.value : x)))}
                placeholder={award.pair ? (i === 0 ? "First person" : "Second person") : "Name"}
                className="flex-1 min-w-[8rem] px-3 py-2 rounded-lg border border-stone-edge text-sm"
                autoFocus={i === 0}
              />
            ))}
            <button type="submit" className="px-3 py-2 rounded-lg bg-ink text-vellum text-xs font-semibold">Add</button>
            <button type="button" onClick={() => setAdding(false)} className="px-2 py-2 text-xs text-stone-mid">Cancel</button>
          </form>
        ) : (
          <button onClick={() => setAdding(true)} className="text-xs font-semibold text-gold-deep hover:underline mb-3 block">
            + Add a finalist by name
          </button>
        ))}

      {/* Nominations */}
      {(!voting || showAll) && (
        <>
          <p className="text-[10px] font-bold uppercase tracking-widest text-stone-light mb-2 mt-2 pt-3 border-t border-parchment-deep" style={accent}>
            Nominations
          </p>
          {nominations.standings.length === 0 ? (
            <p className="text-sm text-stone-light italic">No nominations yet.</p>
          ) : (
            <ol className="space-y-1.5">
              {nominations.standings.slice(0, showAll ? undefined : 5).map((s) => {
                const listed = finalists.some((f) => sameNames(f.names, s.names));
                return (
                  <li key={s.key} className="flex items-center gap-2 text-sm">
                    <span className="flex-1 truncate text-stone-mid">{s.names.join(" & ")}</span>
                    <span className="text-stone-mid tabular-nums w-6 text-right">{s.votes}</span>
                    {phase !== "closed" &&
                      (listed ? (
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gold-deep w-20 text-right">Finalist ✓</span>
                      ) : (
                        <button
                          onClick={() => act(() => adminAddFinalist(award.slug, s.names))}
                          disabled={pending}
                          className="text-[10px] font-bold uppercase tracking-wider text-stone-mid hover:text-ink w-20 text-right"
                        >
                          + Shortlist
                        </button>
                      ))}
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}

      {(nominations.standings.length > 5 || voting || nominations.standings.some((s) => s.reasons.length)) && (
        <button onClick={() => setShowAll((v) => !v)} className="mt-3 text-xs font-semibold text-gold-deep hover:underline">
          {showAll ? "Show less" : voting ? "Show reasons and nominations" : "Show all nominations"}
        </button>
      )}
    </section>
  );
}
