"use server";

import { revalidatePath } from "next/cache";
import { requireAdminSession } from "./admin-session";
import { getSupabase } from "./supabase";
import {
  AWARD_BY_SLUG,
  AWARD_CATEGORIES,
  AWARD_NAME_MAX,
  AWARD_REASON_MAX,
  type AdminAwardName,
  type AdminAwards,
  type AwardBallot,
  type AwardFinalist,
  type AwardPhase,
  type AwardResult,
  type AwardStanding,
  type AwardSuggestion,
  type MyAwardVote,
  type MyFinalistVote,
} from "@/types/awards";

/**
 * The BURP Awards 2026, in three stages (award_settings.phase):
 *
 *  1. nominating — signed-in members type who they'd nominate for each award
 *     (two names for the pair awards), offered members' account names first,
 *     then names others have typed. Names aren't tied to the CRM roster, so
 *     nominations are grouped by a spelling key that ignores capitals, spaces
 *     and punctuation, and admins merge whatever variants are left.
 *  2. voting — admins shortlist finalists (usually the most-nominated) and
 *     members pick one finalist per award.
 *  3. closed — results go to the reveal.
 *
 * Nomination counts and results are only ever shown to admins.
 */

const NOMS = "award_nominations";
const VOTES = "award_votes";
const FINALISTS = "award_finalists";
const MERGES = "award_merges";
const clean = (s: string | null | undefined, max: number) => (s ?? "").trim().replace(/\s+/g, " ").slice(0, max);

/** A name with capitals, accents, spaces and punctuation stripped: "Edison A." → "edisona". */
function nameKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

async function memberId(accessToken: string | null | undefined) {
  if (!accessToken) return null;
  try {
    const { data } = await getSupabase().auth.getUser(accessToken);
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}

async function getPhase(): Promise<AwardPhase> {
  const { data, error } = await getSupabase().from("award_settings").select("phase").eq("id", 1).maybeSingle();
  if (error || !data?.phase) return "nominating";
  return data.phase as AwardPhase;
}

type FinalistRow = { id: string; category: string; nominee_name: string; partner_name: string | null; position: number };

async function loadFinalists(): Promise<{ rows: FinalistRow[]; bySlug: Record<string, AwardFinalist[]> }> {
  const { data } = await getSupabase()
    .from(FINALISTS)
    .select("id, category, nominee_name, partner_name, position")
    .order("position")
    .order("created_at");
  const rows = (data ?? []) as FinalistRow[];
  const bySlug: Record<string, AwardFinalist[]> = {};
  for (const f of rows) {
    (bySlug[f.category] ??= []).push({ id: f.id, names: [f.nominee_name, ...(f.partner_name ? [f.partner_name] : [])] });
  }
  return { rows, bySlug };
}

type FinalistVoteRow = { voter_id: string; category: string; finalist_id: string; reason: string | null };

async function loadVotes(): Promise<FinalistVoteRow[]> {
  const { data } = await getSupabase().from(VOTES).select("voter_id, category, finalist_id, reason");
  return (data ?? []) as FinalistVoteRow[];
}

function refresh() {
  revalidatePath("/admin");
  revalidatePath("/awards");
}

type VoteRow = { voter_id: string; category: string; nominee_name: string; partner_name: string | null; reason: string | null };

/**
 * Turns typed names into who they count for: follows admin merges, and shows
 * each person as an admin named them in a merge, else as their account name,
 * else as most voters spelled it.
 */
async function nameBook() {
  const supabase = getSupabase();
  const [{ data: votes }, { data: merges }, { data: profiles }] = await Promise.all([
    supabase.from(NOMS).select("voter_id, category, nominee_name, partner_name, reason"),
    supabase.from(MERGES).select("variant_key, target_name"),
    supabase.from("profiles").select("full_name"),
  ]);
  const rows = (votes ?? []) as VoteRow[];
  const mergeTo = new Map((merges ?? []).map((m) => [m.variant_key as string, m.target_name as string]));
  const members = [
    ...new Set(
      (profiles ?? [])
        .map((p) => clean(p.full_name, AWARD_NAME_MAX))
        .filter((n) => nameKey(n).length >= 2)
    ),
  ];

  /** The key a raw key finally counts under, after merges. */
  const resolve = (key: string) => {
    let k = key;
    for (let i = 0; i < 10 && mergeTo.has(k); i++) {
      const next = nameKey(mergeTo.get(k)!);
      if (next === k) break;
      k = next;
    }
    return k;
  };

  // How each resolved key has been spelled, to pick the most common.
  const spellings = new Map<string, Map<string, number>>();
  const note = (raw: string) => {
    const k = resolve(nameKey(raw));
    const m = spellings.get(k) ?? new Map<string, number>();
    m.set(raw, (m.get(raw) ?? 0) + 1);
    spellings.set(k, m);
  };
  for (const v of rows) {
    note(v.nominee_name);
    if (v.partner_name) note(v.partner_name);
  }

  const memberName = new Map<string, string>();
  for (const n of members) memberName.set(resolve(nameKey(n)), n);
  const merged = new Map<string, string>();
  for (const target of mergeTo.values()) merged.set(resolve(nameKey(target)), target);

  const display = (key: string) => {
    if (merged.has(key)) return merged.get(key)!;
    if (memberName.has(key)) return memberName.get(key)!;
    const m = spellings.get(key);
    if (!m) return key;
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  };

  return { rows, mergeTo, resolve, display, spellings, members };
}

export async function getAwardBallot(accessToken: string | null): Promise<AwardBallot> {
  const [voter, phase] = await Promise.all([memberId(accessToken), getPhase()]);
  if (!voter) return { signedIn: false, phase };

  const [book, finalists, voteRows] = await Promise.all([nameBook(), loadFinalists(), loadVotes()]);

  const nominations: Record<string, MyAwardVote> = {};
  for (const v of book.rows.filter((r) => r.voter_id === voter)) {
    nominations[v.category] = { nominee: v.nominee_name, partner: v.partner_name, reason: v.reason };
  }
  const votes: Record<string, MyFinalistVote> = {};
  for (const v of voteRows.filter((r) => r.voter_id === voter)) {
    votes[v.category] = { finalistId: v.finalist_id, reason: v.reason };
  }

  // Members' account names first, then names already typed anywhere (across all
  // awards, so the list doesn't hint at who's up for what).
  const seen = new Set<string>();
  const suggestions: AwardSuggestion[] = [];
  for (const name of [...book.members].sort((a, b) => a.localeCompare(b))) {
    const k = book.resolve(nameKey(name));
    if (seen.has(k)) continue;
    seen.add(k);
    suggestions.push({ name: book.display(k), member: true });
  }
  const typed = new Set<string>();
  for (const v of book.rows) {
    for (const n of [v.nominee_name, v.partner_name]) if (n) typed.add(book.resolve(nameKey(n)));
  }
  for (const k of [...typed].filter((k) => !seen.has(k)).sort()) {
    suggestions.push({ name: book.display(k), member: false });
  }

  return {
    signedIn: true,
    phase,
    suggestions: phase === "nominating" ? suggestions.slice(0, 600) : [],
    nominations,
    finalists: phase === "nominating" ? {} : finalists.bySlug,
    votes,
    nominatorCount: new Set(book.rows.map((r) => r.voter_id)).size,
    voterCount: new Set(voteRows.map((r) => r.voter_id)).size,
  };
}

/** Nominate someone (or a pair) for an award, or change your nomination. */
export async function nominateForAward(
  accessToken: string | null,
  input: { category: string; nominee: string; partner?: string | null; reason?: string | null }
): Promise<{ error?: string }> {
  try {
    const voter = await memberId(accessToken);
    if (!voter) return { error: "Please sign in again." };

    const award = AWARD_BY_SLUG.get(input.category);
    if (!award) return { error: "That award doesn't exist." };
    if ((await getPhase()) !== "nominating") return { error: "Nominations have closed — thank you!" };

    const names = [clean(input.nominee, AWARD_NAME_MAX), ...(award.pair ? [clean(input.partner, AWARD_NAME_MAX)] : [])];
    if (names.some((n) => nameKey(n).length < 2)) return { error: award.pair ? "Type both names for this one." : "Type a name first." };
    if (award.pair && nameKey(names[0]) === nameKey(names[1])) return { error: "Type two different people." };

    // Store pairs in a fixed order so "A & B" and "B & A" are the same pair.
    const [nominee_name, partner_name] = award.pair
      ? [...names].sort((a, b) => nameKey(a).localeCompare(nameKey(b)))
      : [names[0], null];
    const reason = clean(input.reason, AWARD_REASON_MAX) || null;

    const { error } = await getSupabase()
      .from(NOMS)
      .upsert(
        { voter_id: voter, category: award.slug, nominee_name, partner_name, reason, updated_at: new Date().toISOString() },
        { onConflict: "voter_id,category" }
      );
    if (error) return { error: "Couldn't save your nomination. Please try again." };
    return {};
  } catch {
    return { error: "Couldn't save your nomination. Please try again." };
  }
}

/** Vote for one finalist in an award, or change your vote. */
export async function voteForFinalist(
  accessToken: string | null,
  input: { category: string; finalistId: string; reason?: string | null }
): Promise<{ error?: string }> {
  try {
    const voter = await memberId(accessToken);
    if (!voter) return { error: "Please sign in again to vote." };
    if ((await getPhase()) !== "voting") return { error: "Voting isn't open right now." };
    const { data: f } = await getSupabase().from(FINALISTS).select("category").eq("id", input.finalistId).maybeSingle();
    if (!f || f.category !== input.category) return { error: "That finalist isn't in this award any more. Please refresh." };
    const { error } = await getSupabase()
      .from(VOTES)
      .upsert(
        {
          voter_id: voter,
          category: input.category,
          finalist_id: input.finalistId,
          reason: clean(input.reason, AWARD_REASON_MAX) || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "voter_id,category" }
      );
    return error ? { error: "Couldn't save your vote. Please try again." } : {};
  } catch {
    return { error: "Couldn't save your vote. Please try again." };
  }
}

/** Take back your nomination (while nominating) or vote (while voting) for one award. */
export async function clearAwardChoice(accessToken: string | null, category: string): Promise<{ error?: string }> {
  try {
    const voter = await memberId(accessToken);
    if (!voter) return { error: "Please sign in again." };
    const phase = await getPhase();
    if (phase === "closed") return { error: "The awards have closed." };
    const { error } = await getSupabase()
      .from(phase === "nominating" ? NOMS : VOTES)
      .delete()
      .eq("voter_id", voter)
      .eq("category", category);
    return error ? { error: "Couldn't clear that." } : {};
  } catch {
    return { error: "Couldn't clear that." };
  }
}

// ── Admin ────────────────────────────────────────────────────────────────

/** Edit distance between two short strings. */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/** Two spellings that are probably the same person: "edison"/"edisonade", "enoch"/"enioch". */
function lookAlike(a: string, b: string) {
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return true;
  return distance(a, b) <= (Math.min(a.length, b.length) >= 6 ? 2 : 1);
}

/** Nomination counts per award, and every distinct name for merging. */
async function tallyNominations(): Promise<Pick<AdminAwards, "nominatorCount" | "nominations" | "names">> {
  const { rows, mergeTo, resolve, display, spellings } = await nameBook();

  const results: AwardResult[] = AWARD_CATEGORIES.map((award) => {
    const inAward = rows.filter((v) => v.category === award.slug);
    const byKey = new Map<string, AwardStanding>();
    for (const v of inAward) {
      const keys = [v.nominee_name, v.partner_name]
        .filter((n): n is string => !!n)
        .map((n) => resolve(nameKey(n)))
        .sort();
      const key = keys.join("+");
      const s = byKey.get(key) ?? { key, names: keys.map(display), votes: 0, reasons: [] };
      s.votes += 1;
      if (v.reason) s.reasons.push(v.reason);
      byKey.set(key, s);
    }
    const standings = [...byKey.values()].sort((a, b) => b.votes - a.votes || a.names.join().localeCompare(b.names.join()));
    return { slug: award.slug, totalVotes: inAward.length, standings };
  });

  // Every distinct name, for spotting and merging spelling variants.
  const mentions = new Map<string, number>();
  for (const v of rows) {
    for (const n of [v.nominee_name, v.partner_name]) {
      if (!n) continue;
      const k = resolve(nameKey(n));
      mentions.set(k, (mentions.get(k) ?? 0) + 1);
    }
  }
  const keys = [...mentions.keys()];
  const names: AdminAwardName[] = keys
    .map((key) => ({
      key,
      name: display(key),
      votes: mentions.get(key)!,
      spellings: [...(spellings.get(key)?.keys() ?? [])],
      mergedFrom: [...mergeTo.keys()].filter((variant) => variant !== key && resolve(variant) === key),
      similar: keys.filter((other) => other !== key && lookAlike(key, other)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return { nominatorCount: new Set(rows.map((r) => r.voter_id)).size, nominations: results, names };
}

/** Votes per finalist in each award (finalists with no votes included). */
function tallyVotes(finalists: Record<string, AwardFinalist[]>, votes: FinalistVoteRow[]): AwardResult[] {
  return AWARD_CATEGORIES.map((award) => {
    const inAward = votes.filter((v) => v.category === award.slug);
    const standings: AwardStanding[] = (finalists[award.slug] ?? []).map((f) => {
      const mine = inAward.filter((v) => v.finalist_id === f.id);
      return { key: f.id, names: f.names, votes: mine.length, reasons: mine.map((v) => v.reason).filter((r): r is string => !!r) };
    });
    standings.sort((a, b) => b.votes - a.votes || a.names.join().localeCompare(b.names.join()));
    return { slug: award.slug, totalVotes: inAward.length, standings };
  });
}

export async function adminGetAwards(): Promise<AdminAwards> {
  await requireAdminSession();
  try {
    const [phase, noms, finalists, votes] = await Promise.all([getPhase(), tallyNominations(), loadFinalists(), loadVotes()]);
    return {
      phase,
      ...noms,
      finalists: finalists.bySlug,
      voterCount: new Set(votes.map((v) => v.voter_id)).size,
      results: tallyVotes(finalists.bySlug, votes),
    };
  } catch {
    return { phase: "nominating", nominatorCount: 0, voterCount: 0, nominations: [], finalists: {}, results: [], names: [] };
  }
}

export async function adminSetAwardPhase(phase: AwardPhase): Promise<{ error?: string }> {
  await requireAdminSession();
  if (phase === "voting") {
    const { bySlug } = await loadFinalists();
    const empty = AWARD_CATEGORIES.filter((c) => (bySlug[c.slug]?.length ?? 0) === 0);
    if (empty.length === AWARD_CATEGORIES.length) return { error: "Shortlist some finalists before opening voting." };
  }
  const { error } = await getSupabase().from("award_settings").upsert({ id: 1, phase });
  if (error) return { error: "Couldn't change the stage. Has schema-awards-nominations.sql been run?" };
  refresh();
  return {};
}

/**
 * Replace every award's shortlist with its most-nominated names: the top
 * `size`, plus anyone tied with the last place (up to two extra). Refused
 * once votes exist, because changing the shortlist would delete them.
 */
export async function adminShortlistTop(size: number): Promise<{ error?: string; message?: string }> {
  await requireAdminSession();
  const supabase = getSupabase();
  const { count } = await supabase.from(VOTES).select("id", { count: "exact", head: true });
  if ((count ?? 0) > 0) return { error: "People have already voted, so the shortlists can't be rebuilt. Add or remove finalists one by one." };

  const { nominations } = await tallyNominations();
  const rows: { category: string; nominee_name: string; partner_name: string | null; position: number }[] = [];
  for (const r of nominations) {
    const cut = r.standings[size - 1]?.votes ?? 0;
    const picked = r.standings.filter((s, i) => i < size || (s.votes === cut && i < size + 2));
    picked.forEach((s, i) =>
      rows.push({ category: r.slug, nominee_name: s.names[0], partner_name: s.names[1] ?? null, position: i })
    );
  }
  if (rows.length === 0) return { error: "There are no nominations yet." };

  const { error: delError } = await supabase.from(FINALISTS).delete().not("id", "is", null);
  if (delError) return { error: "Couldn't clear the old shortlists." };
  const { error } = await supabase.from(FINALISTS).insert(rows);
  if (error) return { error: "Couldn't save the shortlists." };
  refresh();
  const short = nominations.filter((r) => r.standings.length === 0).length;
  return {
    message: `Shortlisted ${rows.length} finalists across ${AWARD_CATEGORIES.length - short} awards.${
      short ? ` ${short} ${short === 1 ? "award has" : "awards have"} no nominations yet.` : ""
    }`,
  };
}

/** Add one finalist (or pair) to an award's shortlist. */
export async function adminAddFinalist(category: string, names: string[]): Promise<{ error?: string }> {
  await requireAdminSession();
  const award = AWARD_BY_SLUG.get(category);
  if (!award) return { error: "That award doesn't exist." };
  const cleaned = names.map((n) => clean(n, AWARD_NAME_MAX)).filter((n) => nameKey(n).length >= 2);
  if (cleaned.length !== (award.pair ? 2 : 1)) return { error: award.pair ? "Enter both names." : "Enter a name." };
  const { bySlug } = await loadFinalists();
  const existing = bySlug[category] ?? [];
  const key = cleaned.map(nameKey).sort().join("+");
  if (existing.some((f) => f.names.map(nameKey).sort().join("+") === key)) return { error: "They're already on the shortlist." };
  const { error } = await getSupabase()
    .from(FINALISTS)
    .insert({ category, nominee_name: cleaned[0], partner_name: cleaned[1] ?? null, position: existing.length });
  if (error) return { error: "Couldn't add them." };
  refresh();
  return {};
}

/** Take a finalist off a shortlist (any votes for them are removed too). */
export async function adminRemoveFinalist(id: string): Promise<{ error?: string }> {
  await requireAdminSession();
  const { error } = await getSupabase().from(FINALISTS).delete().eq("id", id);
  if (error) return { error: "Couldn't remove them." };
  refresh();
  return {};
}

/** Count every vote for one name as a vote for another (across all awards). */
export async function adminMergeAwardName(fromKey: string, intoKey: string): Promise<{ error?: string }> {
  await requireAdminSession();
  if (!fromKey || !intoKey || fromKey === intoKey) return { error: "Pick a different name to merge into." };
  const { resolve, display } = await nameBook();
  if (resolve(intoKey) === fromKey) return { error: "Those two are already merged the other way round." };
  const { error } = await getSupabase()
    .from(MERGES)
    .upsert({ variant_key: fromKey, target_name: display(resolve(intoKey)) }, { onConflict: "variant_key" });
  if (error) return { error: "Couldn't merge those names." };
  revalidatePath("/admin");
  return {};
}

/** Undo a merge: that spelling counts on its own again. */
export async function adminUnmergeAwardName(variantKey: string): Promise<{ error?: string }> {
  await requireAdminSession();
  const { error } = await getSupabase().from(MERGES).delete().eq("variant_key", variantKey);
  if (error) return { error: "Couldn't undo that merge." };
  revalidatePath("/admin");
  return {};
}
