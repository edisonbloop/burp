"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { adminMergeAwardName, adminSetAwardVotingOpen, adminUnmergeAwardName } from "@/lib/awards-actions";
import { AWARD_BY_SLUG, type AdminAwardName, type AdminAwards } from "@/types/awards";

const accent = { fontFamily: "var(--font-accent)" };
const display = { fontFamily: "var(--font-display)" };

/** BURP Awards: turnout, open/close voting, live standings, and the reveal. */
export default function AdminAwardsPanel({ awards }: { awards: AdminAwards }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showNames, setShowNames] = useState(false);

  const nameByKey = new Map(awards.names.map((n) => [n.key, n]));
  const flagged = awards.names.filter((n) => n.similar.length > 0);

  function merge(from: AdminAwardName, intoKey: string) {
    const into = nameByKey.get(intoKey);
    if (!into || !confirm(`Count every vote for “${from.name}” as a vote for “${into.name}”? You can undo this.`)) return;
    setError("");
    start(async () => {
      const res = await adminMergeAwardName(from.key, intoKey);
      if (res.error) setError(res.error);
      else router.refresh();
    });
  }

  function unmerge(variantKey: string) {
    setError("");
    start(async () => {
      const res = await adminUnmergeAwardName(variantKey);
      if (res.error) setError(res.error);
      else router.refresh();
    });
  }

  function setOpen(open: boolean) {
    if (!open && !confirm("Close voting? Members won't be able to vote or change votes.")) return;
    setError("");
    start(async () => {
      const res = await adminSetAwardVotingOpen(open);
      if (res.error) setError(res.error);
      else router.refresh();
    });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/awards`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center gap-4 justify-between">
        <div className="flex flex-wrap gap-3">
          <div className="rounded-2xl border border-stone-edge bg-white px-5 py-3">
            <div className="text-2xl font-bold text-ink" style={display}>{awards.voterCount}</div>
            <div className="text-[10px] font-bold tracking-widest uppercase text-stone-light" style={accent}>Members voted</div>
          </div>
          <div className={`rounded-2xl border px-5 py-3 ${awards.open ? "border-green-200 bg-green-50" : "border-stone-edge bg-parchment-soft"}`}>
            <div className={`text-2xl font-bold ${awards.open ? "text-green-700" : "text-stone-mid"}`} style={display}>
              {awards.open ? "Open" : "Closed"}
            </div>
            <div className="text-[10px] font-bold tracking-widest uppercase text-stone-light" style={accent}>Voting</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={copyLink} className="px-4 py-2.5 rounded-xl border border-stone-edge bg-white text-sm font-semibold text-ink hover:bg-parchment-soft">
            {copied ? "Copied ✓" : "Copy voting link"}
          </button>
          <button
            onClick={() => setOpen(!awards.open)}
            disabled={pending}
            className="px-4 py-2.5 rounded-xl border border-stone-edge bg-white text-sm font-semibold text-ink hover:bg-parchment-soft disabled:opacity-50"
          >
            {awards.open ? "Close voting" : "Reopen voting"}
          </button>
          <Link
            href="/awards/reveal"
            target="_blank"
            className="px-4 py-2.5 rounded-xl bg-[#14233A] text-[#E8C9A0] text-sm font-semibold hover:opacity-90"
          >
            🏆 Open the reveal
          </Link>
        </div>
      </div>

      {error && <p className="text-sm text-red-700">{error}</p>}

      <p className="text-sm text-stone-mid">
        Signed-in members type the names they vote for; people with BURP accounts are suggested first. Capitals, spaces and
        punctuation are ignored when counting, so &ldquo;edison&rdquo; and &ldquo;Edison&rdquo; are the same — but &ldquo;Edison&rdquo;
        and &ldquo;Edison Ade&rdquo; aren&rsquo;t until you merge them below. Results here are for admins only — keep them off
        the projector until the reveal.
      </p>

      <section className={`rounded-2xl border bg-white ${flagged.length ? "border-amber-300" : "border-stone-edge"}`}>
        <button onClick={() => setShowNames((v) => !v)} className="w-full flex items-center justify-between px-5 py-4 text-left">
          <span className="font-bold text-ink text-lg" style={display}>
            Names voted for
            <span className="ml-3 text-sm font-normal text-stone-mid" style={{ fontFamily: "var(--font-sans)" }}>
              {awards.names.length} different
              {flagged.length > 0 && (
                <span className="ml-2 text-amber-700 font-semibold">· {flagged.length} might be the same person as another</span>
              )}
            </span>
          </span>
          <span className="text-stone-light">{showNames ? "▴" : "▾"}</span>
        </button>
        {showNames && (
          <ul className="divide-y divide-parchment-deep border-t border-parchment-deep">
            {awards.names.length === 0 && <li className="px-5 py-6 text-center text-sm text-stone-light">No votes yet.</li>}
            {awards.names.map((n) => (
              <li key={n.key} className={`px-5 py-3 text-sm ${n.similar.length ? "bg-amber-50/50" : ""}`}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-ink">{n.name}</span>
                  <span className="text-xs text-stone-light">
                    {n.votes} vote{n.votes === 1 ? "" : "s"}
                  </span>
                  {n.spellings.length > 1 && (
                    <span className="text-xs text-stone-mid">typed as {n.spellings.map((x) => `“${x}”`).join(", ")}</span>
                  )}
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
                          <option key={k} value={k}>
                            {nameByKey.get(k)?.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Everyone">
                      {awards.names
                        .filter((o) => o.key !== n.key)
                        .map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.name}
                          </option>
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
                        onClick={() => unmerge(k)}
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
        {awards.results.map((r) => {
          const award = AWARD_BY_SLUG.get(r.slug)!;
          const top = r.standings[0]?.votes ?? 0;
          const tied = r.standings.filter((s) => s.votes === top && top > 0).length > 1;
          const isOpen = expanded === r.slug;
          return (
            <section key={r.slug} className="rounded-2xl border border-stone-edge bg-white p-5">
              <header className="flex items-start gap-3 mb-4">
                <span className="text-2xl" aria-hidden>{award.emoji}</span>
                <div className="flex-1 min-w-0">
                  <h3 className="font-bold text-ink text-lg leading-tight" style={display}>{award.title}</h3>
                  <p className="text-xs text-stone-light">
                    {r.totalVotes} vote{r.totalVotes === 1 ? "" : "s"}
                    {tied && <span className="ml-2 text-amber-700 font-semibold">· Tie for first</span>}
                  </p>
                </div>
              </header>
              {r.standings.length === 0 ? (
                <p className="text-sm text-stone-light italic">No votes yet.</p>
              ) : (
                <ol className="space-y-2">
                  {r.standings.slice(0, isOpen ? undefined : 3).map((s, i) => (
                    <li key={s.key}>
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span className={`truncate ${i === 0 ? "font-semibold text-ink" : "text-stone-mid"}`}>
                          {s.votes === top ? "🏆 " : ""}
                          {s.names.join(" & ")}
                        </span>
                        <span className="text-stone-mid tabular-nums">{s.votes}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-parchment-deep overflow-hidden">
                        <div className={`h-full ${s.votes === top ? "bg-gold" : "bg-stone-light"}`} style={{ width: `${(s.votes / top) * 100}%` }} />
                      </div>
                      {isOpen && s.reasons.length > 0 && (
                        <ul className="mt-2 mb-3 space-y-1">
                          {s.reasons.map((reason, j) => (
                            <li key={j} className="text-xs text-stone-mid italic pl-3 border-l-2 border-gold-soft">“{reason}”</li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ol>
              )}
              {r.standings.length > 0 && (r.standings.length > 3 || r.standings.some((s) => s.reasons.length)) && (
                <button onClick={() => setExpanded(isOpen ? null : r.slug)} className="mt-3 text-xs font-semibold text-gold-deep hover:underline">
                  {isOpen ? "Show less" : "Show everyone and reasons"}
                </button>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
