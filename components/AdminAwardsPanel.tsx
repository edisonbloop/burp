"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { adminGetAwardLink, adminResetAwardVoter, adminSetAwardVotingOpen, adminSetPersonPhone } from "@/lib/awards-actions";
import { AWARD_BY_SLUG, AWARD_CATEGORIES, type AdminAwards, type AdminAwardVoter } from "@/types/awards";

const accent = { fontFamily: "var(--font-accent)" };
const display = { fontFamily: "var(--font-display)" };

/** BURP Awards: turnout, open/close voting, live standings, and the reveal. */
export default function AdminAwardsPanel({ awards }: { awards: AdminAwards }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState<string | null>(null);
  const [showVoters, setShowVoters] = useState(false);
  const [missingOnly, setMissingOnly] = useState(false);
  const [phones, setPhones] = useState<Record<string, string>>({});
  const [savedPhone, setSavedPhone] = useState<string | null>(null);

  const noPhone = awards.people.filter((p) => !p.phone).length;
  const shown = missingOnly ? awards.people.filter((p) => !p.phone) : awards.people;

  function savePhone(p: AdminAwardVoter) {
    const value = phones[p.id];
    if (value === undefined || value.trim() === (p.phone ?? "")) return;
    setError("");
    start(async () => {
      const res = await adminSetPersonPhone(p.id, value);
      if (res.error) return setError(`${p.name}: ${res.error}`);
      setSavedPhone(p.id);
      setTimeout(() => setSavedPhone(null), 1500);
      router.refresh();
    });
  }

  function copyPersonLink(p: AdminAwardVoter) {
    setError("");
    start(async () => {
      const res = p.token ? { token: p.token } : await adminGetAwardLink(p.id);
      if (!res.token) return setError(("error" in res && res.error) || "Couldn't make a link.");
      try {
        await navigator.clipboard.writeText(`${window.location.origin}/awards?me=${res.token}`);
        setLinkCopied(p.id);
        setTimeout(() => setLinkCopied(null), 1800);
      } catch {}
      if (!p.token) router.refresh();
    });
  }

  function reset(p: AdminAwardVoter) {
    if (!confirm(`Free up ${p.name}'s name? Their ${p.voted} vote${p.voted === 1 ? "" : "s"} will be deleted and any link you sent them stops working.`)) return;
    setError("");
    start(async () => {
      const res = await adminResetAwardVoter(p.id);
      if (res.error) setError(res.error);
      else router.refresh();
    });
  }

  const finished = awards.people.filter((p) => p.voted === AWARD_CATEGORIES.length).length;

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
            <div className="text-[10px] font-bold tracking-widest uppercase text-stone-light" style={accent}>People voted</div>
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
        Everyone in People (CRM) who isn&rsquo;t marked Inactive can vote and be voted for — no sign-in. People start voting by
        entering their phone number, so each person needs a number saved (it&rsquo;s saved to their CRM record). For anyone
        without one you can copy their private link instead. Results here are for admins only — keep them off the projector
        until the reveal.
      </p>

      <section className="rounded-2xl border border-stone-edge bg-white">
        <button onClick={() => setShowVoters((v) => !v)} className="w-full flex items-center justify-between px-5 py-4 text-left">
          <span className="font-bold text-ink text-lg" style={display}>
            Who&rsquo;s voted
            <span className="ml-3 text-sm font-normal text-stone-mid" style={{ fontFamily: "var(--font-sans)" }}>
              {finished} finished · {awards.voterCount} started · {awards.people.length} on the list
              {noPhone > 0 && <span className="ml-2 text-amber-700 font-semibold">· {noPhone} without a phone number</span>}
            </span>
          </span>
          <span className="text-stone-light">{showVoters ? "▴" : "▾"}</span>
        </button>
        {showVoters && (
          <div className="border-t border-parchment-deep">
          <label className="flex items-center gap-2 px-5 py-3 text-xs text-stone-mid bg-parchment-soft">
            <input type="checkbox" checked={missingOnly} onChange={(e) => setMissingOnly(e.target.checked)} />
            Only show people without a phone number
          </label>
          <ul className="divide-y divide-parchment-deep">
            {shown.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                <span className="flex-1 min-w-40 text-ink">{p.name}</span>
                <span className="flex items-center gap-1.5">
                  <input
                    type="tel"
                    value={phones[p.id] ?? p.phone ?? ""}
                    onChange={(e) => setPhones((m) => ({ ...m, [p.id]: e.target.value }))}
                    onBlur={() => savePhone(p)}
                    onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
                    placeholder="Add phone number"
                    aria-label={`Phone number for ${p.name}`}
                    className={`w-44 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none focus:border-gold ${
                      p.phone ? "border-stone-edge bg-white" : "border-amber-300 bg-amber-50"
                    }`}
                  />
                  <span className="w-4 text-xs text-green-700">{savedPhone === p.id ? "✓" : ""}</span>
                </span>
                <span
                  className={`text-xs ${
                    p.voted === AWARD_CATEGORIES.length ? "text-green-700 font-semibold" : p.voted ? "text-amber-700" : "text-stone-light"
                  }`}
                >
                  {p.voted === AWARD_CATEGORIES.length
                    ? "✓ All done"
                    : p.voted
                      ? `${p.voted} of ${AWARD_CATEGORIES.length}`
                      : p.token
                        ? "Started, no votes yet"
                        : "Not started"}
                </span>
                <button onClick={() => copyPersonLink(p)} disabled={pending} className="text-xs font-semibold text-gold-deep hover:underline disabled:opacity-50">
                  {linkCopied === p.id ? "Copied ✓" : "Copy their link"}
                </button>
                {p.token && (
                  <button onClick={() => reset(p)} disabled={pending} className="text-xs text-stone-light hover:text-red-700 disabled:opacity-50">
                    Reset
                  </button>
                )}
              </li>
            ))}
            {shown.length === 0 && <li className="px-5 py-6 text-center text-sm text-stone-light">Everyone has a phone number 🎉</li>}
          </ul>
          </div>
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
