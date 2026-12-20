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
  type AwardResult,
  type AwardStanding,
  type AwardSuggestion,
  type MyAwardVote,
} from "@/types/awards";

/**
 * The BURP Awards 2026. Signed-in members vote once per award by typing a
 * name (two for the pair awards) and can change their mind until voting
 * closes. While typing they're offered members' account names first, then
 * names others have typed. Names aren't tied to the CRM roster, so votes are
 * grouped by a spelling key that ignores capitals, spaces and punctuation, and
 * admins can merge whatever variants are left ("Edison" → "Edison Ade")
 * before the reveal. Results are only ever shown to admins.
 */

const VOTES = "award_votes";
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

async function votingOpen(): Promise<boolean> {
  const { data } = await getSupabase().from("award_settings").select("voting_open").eq("id", 1).maybeSingle();
  return data?.voting_open ?? true;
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
    supabase.from(VOTES).select("voter_id, category, nominee_name, partner_name, reason"),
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
  const voter = await memberId(accessToken);
  if (!voter) return { signedIn: false };

  const [open, book] = await Promise.all([votingOpen(), nameBook()]);

  const votes: Record<string, MyAwardVote> = {};
  for (const v of book.rows.filter((r) => r.voter_id === voter)) {
    votes[v.category] = { nominee: v.nominee_name, partner: v.partner_name, reason: v.reason };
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
    open,
    suggestions: suggestions.slice(0, 600),
    votes,
    voterCount: new Set(book.rows.map((r) => r.voter_id)).size,
  };
}

export async function castAwardVote(
  accessToken: string | null,
  input: { category: string; nominee: string; partner?: string | null; reason?: string | null }
): Promise<{ error?: string }> {
  try {
    const voter = await memberId(accessToken);
    if (!voter) return { error: "Please sign in again to vote." };

    const award = AWARD_BY_SLUG.get(input.category);
    if (!award) return { error: "That award doesn't exist." };
    if (!(await votingOpen())) return { error: "Voting has closed — thank you for taking part!" };

    const names = [clean(input.nominee, AWARD_NAME_MAX), ...(award.pair ? [clean(input.partner, AWARD_NAME_MAX)] : [])];
    if (names.some((n) => nameKey(n).length < 2)) return { error: award.pair ? "Type both names for this one." : "Type a name first." };
    if (award.pair && nameKey(names[0]) === nameKey(names[1])) return { error: "Type two different people." };

    // Store pairs in a fixed order so "A & B" and "B & A" are the same pair.
    const [nominee_name, partner_name] = award.pair
      ? [...names].sort((a, b) => nameKey(a).localeCompare(nameKey(b)))
      : [names[0], null];
    const reason = clean(input.reason, AWARD_REASON_MAX) || null;

    const { error } = await getSupabase()
      .from(VOTES)
      .upsert(
        { voter_id: voter, category: award.slug, nominee_name, partner_name, reason, updated_at: new Date().toISOString() },
        { onConflict: "voter_id,category" }
      );
    if (error) return { error: "Couldn't save your vote. Please try again." };
    return {};
  } catch {
    return { error: "Couldn't save your vote. Please try again." };
  }
}

export async function clearAwardVote(accessToken: string | null, category: string): Promise<{ error?: string }> {
  try {
    const voter = await memberId(accessToken);
    if (!voter) return { error: "Please sign in again." };
    if (!(await votingOpen())) return { error: "Voting has closed." };
    const { error } = await getSupabase().from(VOTES).delete().eq("voter_id", voter).eq("category", category);
    return error ? { error: "Couldn't clear that vote." } : {};
  } catch {
    return { error: "Couldn't clear that vote." };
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

async function tally(): Promise<Omit<AdminAwards, "open">> {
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

  return { voterCount: new Set(rows.map((r) => r.voter_id)).size, results, names };
}

export async function adminGetAwards(): Promise<AdminAwards> {
  await requireAdminSession();
  try {
    const [open, t] = await Promise.all([votingOpen(), tally()]);
    return { open, ...t };
  } catch {
    return { open: false, voterCount: 0, results: [], names: [] };
  }
}

export async function adminSetAwardVotingOpen(open: boolean): Promise<{ error?: string }> {
  await requireAdminSession();
  const { error } = await getSupabase().from("award_settings").upsert({ id: 1, voting_open: open });
  if (error) return { error: "Couldn't update voting." };
  revalidatePath("/admin");
  revalidatePath("/awards");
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
