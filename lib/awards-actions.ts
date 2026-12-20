"use server";

import { revalidatePath } from "next/cache";
import { requireAdminSession } from "./admin-session";
import { getSupabase } from "./supabase";
import {
  AWARD_BY_SLUG,
  AWARD_CATEGORIES,
  AWARD_REASON_MAX,
  type AdminAwards,
  type AwardBallot,
  type AwardNominee,
  type AwardResult,
  type AwardStanding,
  type MyAwardVote,
} from "@/types/awards";

/**
 * The BURP Awards 2026. Signed-in members vote once per award (a pair for the
 * pair awards) and can change their mind until voting closes. Nominees are the
 * CRM roster minus inactive people, and never the voter themself (when their
 * account is linked to a person). Results are only ever shown to admins — the
 * winners are revealed on the night.
 */

const TABLE = "award_votes";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (s: string | null | undefined, max: number) => (s ?? "").trim().replace(/\s+/g, " ").slice(0, max);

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

async function allNominees(): Promise<(AwardNominee & { linked_user_id: string | null })[]> {
  const { data } = await getSupabase()
    .from("people")
    .select("id, full_name, linked_user_id")
    .neq("status", "inactive")
    .order("full_name");
  return (data ?? []).map((p) => ({ id: p.id, name: p.full_name, linked_user_id: p.linked_user_id }));
}

async function voterCount() {
  const { data } = await getSupabase().from(TABLE).select("voter_id");
  return new Set((data ?? []).map((v) => v.voter_id)).size;
}

export async function getAwardBallot(accessToken: string | null): Promise<AwardBallot> {
  const voter = await memberId(accessToken);
  if (!voter) return { signedIn: false };

  const supabase = getSupabase();
  const [open, people, mine, count] = await Promise.all([
    votingOpen(),
    allNominees(),
    supabase.from(TABLE).select("category, nominee_id, partner_id, reason").eq("voter_id", voter),
    voterCount(),
  ]);

  const votes: Record<string, MyAwardVote> = {};
  for (const v of mine.data ?? []) votes[v.category] = { nominee_id: v.nominee_id, partner_id: v.partner_id, reason: v.reason };

  return {
    signedIn: true,
    open,
    nominees: people.filter((p) => p.linked_user_id !== voter).map(({ id, name }) => ({ id, name })),
    votes,
    voterCount: count,
  };
}

export async function castAwardVote(
  accessToken: string | null,
  input: { category: string; nominee_id: string; partner_id?: string | null; reason?: string | null }
): Promise<{ error?: string }> {
  try {
    const voter = await memberId(accessToken);
    if (!voter) return { error: "Please sign in again to vote." };

    const award = AWARD_BY_SLUG.get(input.category);
    if (!award) return { error: "That award doesn't exist." };
    if (!(await votingOpen())) return { error: "Voting has closed — thank you for taking part!" };

    const picks = [input.nominee_id, ...(award.pair ? [input.partner_id ?? ""] : [])];
    if (!picks.every((id) => UUID.test(id))) return { error: award.pair ? "Pick two people for this one." : "Pick someone first." };
    if (award.pair && picks[0] === picks[1]) return { error: "Pick two different people." };

    const valid = new Map((await allNominees()).map((p) => [p.id, p]));
    for (const id of picks) {
      const p = valid.get(id);
      if (!p) return { error: "That person isn't on the list any more — refresh and try again." };
      if (p.linked_user_id === voter) return { error: "Nice try — you can't vote for yourself 😄" };
    }

    // Store pairs in a fixed order so "A & B" and "B & A" count as the same pair.
    const [nominee_id, partner_id] = award.pair ? [...picks].sort() : [picks[0], null];
    const reason = clean(input.reason, AWARD_REASON_MAX) || null;

    const { error } = await getSupabase()
      .from(TABLE)
      .upsert(
        { voter_id: voter, category: award.slug, nominee_id, partner_id, reason, updated_at: new Date().toISOString() },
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
    const { error } = await getSupabase().from(TABLE).delete().eq("voter_id", voter).eq("category", category);
    return error ? { error: "Couldn't clear that vote." } : {};
  } catch {
    return { error: "Couldn't clear that vote." };
  }
}

// ── Admin ────────────────────────────────────────────────────────────────

async function tally(): Promise<{ voterCount: number; results: AwardResult[] }> {
  const supabase = getSupabase();
  const [{ data: votes }, { data: people }] = await Promise.all([
    supabase.from(TABLE).select("voter_id, category, nominee_id, partner_id, reason"),
    supabase.from("people").select("id, full_name"),
  ]);
  const nameOf = new Map((people ?? []).map((p) => [p.id, p.full_name as string]));

  const results = AWARD_CATEGORIES.map((award) => {
    const rows = (votes ?? []).filter((v) => v.category === award.slug);
    const byKey = new Map<string, AwardStanding>();
    for (const v of rows) {
      const ids = [v.nominee_id, v.partner_id].filter(Boolean) as string[];
      const key = ids.join("+");
      const s = byKey.get(key) ?? { key, names: ids.map((id) => nameOf.get(id) ?? "Someone"), votes: 0, reasons: [] };
      s.votes += 1;
      if (v.reason) s.reasons.push(v.reason);
      byKey.set(key, s);
    }
    const standings = [...byKey.values()].sort((a, b) => b.votes - a.votes || a.names.join().localeCompare(b.names.join()));
    return { slug: award.slug, totalVotes: rows.length, standings };
  });

  return { voterCount: new Set((votes ?? []).map((v) => v.voter_id)).size, results };
}

export async function adminGetAwards(): Promise<AdminAwards> {
  await requireAdminSession();
  try {
    const [open, t] = await Promise.all([votingOpen(), tally()]);
    return { open, ...t };
  } catch {
    return { open: false, voterCount: 0, results: [] };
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
