"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  adminDrawNames,
  adminFitInLateJoiners,
  adminRemoveEntry,
  adminSetRoundActive,
  adminStartRound,
  adminUndoDraw,
} from "@/lib/secretsanta-actions";
import type { AdminSecretSanta } from "@/types/secretsanta";

const accent = { fontFamily: "var(--font-accent)" };
const btn = "px-4 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider";

export default function AdminSecretSantaPanel({ data }: { data: AdminSecretSanta }) {
  const { round, entries, pairs } = data;
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showPairs, setShowPairs] = useState(false);

  const currentYear = new Date().getFullYear();
  const drawn = pairs.length > 0;
  const late = entries.filter((e) => !e.paired);
  const seen = pairs.filter((p) => p.seen).length;

  function act(fn: () => Promise<{ error?: string; message?: string; drawn?: number }>, ok?: (r: { message?: string; drawn?: number }) => string | undefined) {
    setError("");
    setMessage("");
    startTransition(async () => {
      const res = await fn();
      if (res.error) setError(res.error);
      else {
        const m = ok ? ok(res) : res.message;
        if (m) setMessage(m);
        router.refresh();
      }
    });
  }

  if (!round || round.year < currentYear) {
    return (
      <div className="max-w-lg">
        <p className="text-sm text-stone-mid mb-4">No Secret Santa round for {currentYear} yet.</p>
        <button
          onClick={() => act(() => adminStartRound(currentYear))}
          disabled={isPending}
          className="px-6 py-3 rounded-full bg-ink hover:bg-stone text-vellum font-bold text-xs tracking-widest uppercase"
          style={accent}
        >
          🎁 Start {currentYear} Secret Santa
        </button>
      </div>
    );
  }

  return (
    <div className={isPending ? "opacity-60 pointer-events-none" : ""}>
      {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3 mb-4 font-medium">{error}</p>}
      {message && (
        <p className="text-sm text-gold-deep bg-gold-wash/40 border border-gold-soft/50 rounded-xl px-4 py-3 mb-4 font-medium">{message}</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 mb-4 p-5 rounded-2xl border border-stone-edge bg-parchment-soft">
        <div>
          <p className="text-2xl font-bold text-ink" style={{ fontFamily: "var(--font-display)" }}>
            {round.year} Secret Santa
          </p>
          <p className="text-sm text-stone-mid mt-1">
            {entries.length} joined
            {drawn && ` · names drawn · ${seen} of ${pairs.length} have looked`}
            {round.is_active ? (
              <span className="ml-2 text-[10px] font-bold uppercase tracking-wider text-success-earthen">● Joining open</span>
            ) : (
              <span className="ml-2 text-[10px] font-bold uppercase tracking-wider text-stone-light">● Joining closed</span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => navigator.clipboard?.writeText(`${window.location.origin}/secret-santa`).then(() => setMessage("Link copied."))}
            className={`${btn} border border-stone-edge text-stone-mid hover:border-gold hover:text-ink`}
            style={accent}
          >
            Copy link
          </button>
          <button
            onClick={() => act(() => adminSetRoundActive(round.id, !round.is_active))}
            className={`${btn} border border-stone-edge text-stone-mid hover:border-gold hover:text-ink`}
            style={accent}
          >
            {round.is_active ? "Close joining" : "Reopen joining"}
          </button>
          {!drawn && (
            <button
              onClick={() => {
                if (confirm(`Draw names for all ${entries.length} people? This closes joining.`))
                  act(() => adminDrawNames(round.id), (r) => `🎉 Names drawn for ${r.drawn} people. They can now sign in to see who they're gifting.`);
              }}
              disabled={entries.length < 3}
              className={`${btn} bg-ink hover:bg-stone text-vellum disabled:opacity-40`}
              style={accent}
              title={entries.length < 3 ? "At least 3 people need to join" : undefined}
            >
              🎁 Draw names
            </button>
          )}
          {drawn && late.length > 0 && (
            <button onClick={() => act(() => adminFitInLateJoiners(round.id))} className={`${btn} bg-ink hover:bg-stone text-vellum`} style={accent}>
              Fit in {late.length} late {late.length === 1 ? "joiner" : "joiners"}
            </button>
          )}
          {drawn && seen === 0 && (
            <button
              onClick={() => {
                if (confirm("Undo the draw? Nobody has looked yet, so you can draw again.")) act(() => adminUndoDraw(round.id), () => "Draw undone.");
              }}
              className={`${btn} border border-red-200 text-red-600 hover:bg-red-50`}
              style={accent}
            >
              Undo draw
            </button>
          )}
        </div>
      </div>

      <p className="text-sm text-stone-mid mb-6 leading-relaxed">
        Members sign in at /secret-santa and join under the name their Secret Santa will see. When everyone&rsquo;s in, press{" "}
        <strong>Draw names</strong>: everyone is put in one random circle, so nobody gets themselves and nobody is left out. People who
        join late can be fitted in without changing the match of anyone who has already looked.
      </p>

      <div className="grid lg:grid-cols-2 gap-6">
        <section>
          <h3 className="text-xs font-bold tracking-widest uppercase text-stone-light mb-3" style={accent}>
            Joined ({entries.length})
          </h3>
          {entries.length === 0 ? (
            <p className="text-sm text-stone-mid italic">Nobody has joined yet. Share the link!</p>
          ) : (
            <div className="space-y-1.5 max-h-[28rem] overflow-y-auto pr-1">
              {entries.map((e) => (
                <div key={e.id} className="flex items-start justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-stone-edge bg-white text-sm">
                  <div className="min-w-0">
                    <span className="font-medium text-ink">{e.name}</span>
                    {e.accountName && <span className="ml-2 text-xs text-stone-light">account: {e.accountName}</span>}
                    {drawn && !e.paired && (
                      <span className="ml-2 text-[9px] font-bold uppercase tracking-wider text-amber-700">Joined late</span>
                    )}
                    {e.hint && <p className="text-xs text-stone-mid mt-0.5">💡 {e.hint}</p>}
                  </div>
                  <button
                    onClick={() => {
                      if (confirm(`Take ${e.name} out of Secret Santa?`)) act(() => adminRemoveEntry(e.id), (r) => r.message ?? `${e.name} removed.`);
                    }}
                    className="text-[10px] font-bold text-red-600 hover:underline uppercase tracking-wider flex-shrink-0"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold tracking-widest uppercase text-stone-light" style={accent}>
              Who gifts whom ({pairs.length})
            </h3>
            {drawn && (
              <button onClick={() => setShowPairs((v) => !v)} className="text-xs font-semibold text-stone-mid underline underline-offset-2">
                {showPairs ? "Hide" : "Show (spoilers!)"}
              </button>
            )}
          </div>
          {!drawn ? (
            <p className="text-sm text-stone-mid italic">Names haven&rsquo;t been drawn yet.</p>
          ) : showPairs ? (
            <div className="space-y-1.5 max-h-[28rem] overflow-y-auto pr-1">
              {pairs.map((p) => (
                <div key={p.giverId} className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-stone-edge bg-white text-sm">
                  <span className="font-medium text-ink">{p.giverName}</span>
                  <span className="text-stone-light">→</span>
                  <span className="font-medium text-ink flex-1">{p.recipientName}</span>
                  <span className={`text-[9px] font-bold uppercase tracking-wider ${p.seen ? "text-success-earthen" : "text-stone-light"}`}>
                    {p.seen ? "Seen" : "Not seen"}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-stone-mid italic">Hidden so you don&rsquo;t spoil your own surprise.</p>
          )}
        </section>
      </div>
    </div>
  );
}
