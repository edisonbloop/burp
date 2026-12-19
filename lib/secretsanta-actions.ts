"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { requireAdminSession } from "./admin-session";
import { getSupabase } from "./supabase";
import type { Person } from "@/types/crm";
import {
  CLAIM_COOKIE,
  CLAIM_MAX_AGE_S,
  chooseRecipient,
  createClaimToken,
  isSeen,
  readClaimToken,
} from "./secretsanta-claim";
import type {
  AssignmentMethod,
  SecretSantaMappingRow,
  SecretSantaRound,
  SecretSantaView,
} from "@/types/secretsanta";

/**
 * The round everyone interacts with by default: the one with the latest year.
 */
export async function getLatestRound(): Promise<SecretSantaRound | null> {
  let supabase;
  try {
    supabase = getSupabase();
  } catch {
    return null;
  }

  const { data, error } = await supabase
    .from("secret_santa_rounds")
    .select("*")
    .order("year", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("Error fetching secret santa round:", error);
    return null;
  }

  return (data as SecretSantaRound | null) ?? null;
}

/**
 * Admin: Create the round for a year if it doesn't exist yet, and ensure
 * it's open for picking.
 */
export async function adminStartRound(year: number): Promise<{ error?: string }> {
  try {
    await requireAdminSession();
    const supabase = getSupabase();

    const { data: existing } = await supabase
      .from("secret_santa_rounds")
      .select("id")
      .eq("year", year)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from("secret_santa_rounds")
        .update({ is_active: true })
        .eq("id", existing.id);
      if (error) return { error: error.message };
    } else {
      const { error } = await supabase
        .from("secret_santa_rounds")
        .insert({ year, is_active: true });
      if (error) return { error: error.message };
    }

    revalidatePath("/admin");
    revalidatePath("/secret-santa");
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to start round" };
  }
}

/**
 * Admin: Open or close self-picking for a round.
 */
export async function adminSetRoundActive(
  roundId: string,
  isActive: boolean
): Promise<{ error?: string }> {
  try {
    await requireAdminSession();
    const supabase = getSupabase();

    const { error } = await supabase
      .from("secret_santa_rounds")
      .update({ is_active: isActive })
      .eq("id", roundId);

    if (error) return { error: error.message };

    revalidatePath("/admin");
    revalidatePath("/secret-santa");
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to update round" };
  }
}

/**
 * Public: What a visitor to /secret-santa sees. If this device has already
 * revealed a match (signed cookie), show it again; otherwise the list of
 * names to choose from. Never reveals the mapping or who is gifting whom.
 */
export async function getSecretSantaView(): Promise<SecretSantaView> {
  let supabase;
  try {
    supabase = getSupabase();
  } catch {
    return { state: "no_round" };
  }

  const round = await getLatestRound();
  if (!round) return { state: "no_round" };

  const cookieStore = await cookies();
  const claimedId = readClaimToken(cookieStore.get(CLAIM_COOKIE)?.value);
  if (claimedId) {
    const { data: mine } = await supabase
      .from("secret_santa_assignments")
      .select("giver_person_id, recipient_person_id")
      .eq("id", claimedId)
      .eq("round_id", round.id)
      .maybeSingle();

    if (mine) {
      const { data: pair } = await supabase
        .from("people")
        .select("id, full_name")
        .in("id", [mine.giver_person_id, mine.recipient_person_id]);
      const nameOf = (id: string) => pair?.find((p) => p.id === id)?.full_name ?? "Someone";
      return {
        state: "assigned",
        roundYear: round.year,
        giverName: nameOf(mine.giver_person_id),
        recipientName: nameOf(mine.recipient_person_id),
      };
    }
  }

  const { data: people, error } = await supabase
    .from("people")
    .select("id, full_name")
    .eq("secret_santa_opt_out", false)
    .order("full_name", { ascending: true });
  if (error) throw new Error("Couldn't load the list of names. Please try again.");

  const { data: assignments } = await supabase
    .from("secret_santa_assignments")
    .select("giver_person_id, assigned_method")
    .eq("round_id", round.id);

  const takenGivers = new Set(
    (assignments ?? [])
      .filter((a) => isSeen(a.assigned_method as AssignmentMethod))
      .map((a) => a.giver_person_id)
  );

  return {
    state: "choose",
    roundYear: round.year,
    isActive: round.is_active,
    names: (people ?? []).map((p) => ({
      id: p.id,
      name: p.full_name,
      taken: takenGivers.has(p.id),
    })),
  };
}

const ALREADY_USED =
  "That name has already been used to pick. If that wasn't you, let an admin know and they'll sort it out.";

/**
 * Public: A person taps their own name and gets their match — a pairing an
 * admin already made for them, or else a random pick from everyone not yet
 * claimed. Each name works once; the device is then remembered by cookie.
 */
export async function claimMyName(
  personId: string
): Promise<{ error?: string; recipientName?: string }> {
  try {
    if (typeof personId !== "string" || !/^[0-9a-f-]{36}$/i.test(personId)) {
      return { error: "Please choose your name from the list." };
    }

    const supabase = getSupabase();

    const round = await getLatestRound();
    if (!round) return { error: "Secret Santa hasn't started yet." };
    if (!round.is_active) return { error: "Picking is currently closed." };

    // Try a few times in case of a race with another concurrent picker.
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: participants } = await supabase
        .from("people")
        .select("id, full_name")
        .eq("secret_santa_opt_out", false);
      const people = participants ?? [];
      const nameOf = (id: string) => people.find((p) => p.id === id)?.full_name ?? "Someone";

      if (!people.some((p) => p.id === personId)) {
        return { error: "That name isn't on this year's Secret Santa list." };
      }

      const { data: assignments } = await supabase
        .from("secret_santa_assignments")
        .select("id, giver_person_id, recipient_person_id, assigned_method")
        .eq("round_id", round.id);
      const rows = assignments ?? [];

      let assignmentId: string | null = null;
      let recipientId: string | null = null;

      const existing = rows.find((r) => r.giver_person_id === personId);
      if (existing) {
        const method = existing.assigned_method as AssignmentMethod;
        if (isSeen(method)) return { error: ALREADY_USED };

        // An admin already paired them — reveal that pairing and lock the name.
        const { data: updated, error } = await supabase
          .from("secret_santa_assignments")
          .update({ assigned_method: `${method}_seen` })
          .eq("id", existing.id)
          .eq("assigned_method", method)
          .select("id");
        if (error) return { error: error.message };
        if (!updated || updated.length === 0) continue; // changed under us — look again

        assignmentId = existing.id;
        recipientId = existing.recipient_person_id;
      } else {
        const picked = chooseRecipient(
          personId,
          people.map((p) => p.id),
          new Set(rows.map((r) => r.giver_person_id)),
          new Set(rows.map((r) => r.recipient_person_id))
        );
        if (!picked) {
          return { error: "No one is left to be matched with — please let an admin know." };
        }

        const { data: inserted, error } = await supabase
          .from("secret_santa_assignments")
          .insert({
            round_id: round.id,
            giver_person_id: personId,
            recipient_person_id: picked,
            assigned_method: "self_pick" as AssignmentMethod,
          })
          .select("id")
          .single();

        if (error) {
          // Unique-constraint race (same name or same recipient claimed first) — retry.
          if (error.code === "23505") continue;
          return { error: error.message };
        }

        assignmentId = inserted.id;
        recipientId = picked;
      }

      const token = createClaimToken(assignmentId!);
      if (token) {
        const cookieStore = await cookies();
        cookieStore.set(CLAIM_COOKIE, token, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          maxAge: CLAIM_MAX_AGE_S,
          path: "/",
        });
      }

      revalidatePath("/admin");
      return { recipientName: nameOf(recipientId!) };
    }

    return { error: "Couldn't complete your pick due to a conflict — please try again." };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

/**
 * Admin: Full oversight view of a round — every assignment made so far,
 * and who hasn't picked yet.
 */
export async function adminGetRoundOverview(roundId: string): Promise<{
  mapping: SecretSantaMappingRow[];
  notPicked: Person[];
  totalParticipants: number;
}> {
  await requireAdminSession();
  const supabase = getSupabase();

  const { data: people } = await supabase
    .from("people")
    .select("*")
    .eq("secret_santa_opt_out", false)
    .order("full_name", { ascending: true });

  const participants = (people as Person[]) ?? [];
  const byId = new Map(participants.map((p) => [p.id, p]));

  const { data: assignments } = await supabase
    .from("secret_santa_assignments")
    .select("*")
    .eq("round_id", roundId);

  const rows = (assignments ?? []) as {
    id: string;
    giver_person_id: string;
    recipient_person_id: string;
    assigned_method: AssignmentMethod;
  }[];

  const mapping: SecretSantaMappingRow[] = rows.map((row) => ({
    id: row.id,
    giver_person_id: row.giver_person_id,
    giver_name: byId.get(row.giver_person_id)?.full_name ?? "Unknown",
    recipient_person_id: row.recipient_person_id,
    recipient_name: byId.get(row.recipient_person_id)?.full_name ?? "Unknown",
    assigned_method: row.assigned_method,
  }));

  const pickedGiverIds = new Set(rows.map((r) => r.giver_person_id));
  const notPicked = participants.filter((p) => !pickedGiverIds.has(p.id));

  return { mapping, notPicked, totalParticipants: participants.length };
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Build a random bijection givers[] -> recipients[] with no self-matches.
 * Returns null if it genuinely can't be done (e.g. a single giver == single recipient).
 */
function buildMatching(givers: string[], recipients: string[]): string[] | null {
  const n = givers.length;
  if (n === 0) return [];
  if (n === 1) return givers[0] !== recipients[0] ? [recipients[0]] : null;

  for (let attempt = 0; attempt < 25; attempt++) {
    const shuffled = shuffle(recipients);
    for (let i = 0; i < n; i++) {
      if (shuffled[i] === givers[i]) {
        const j = (i + 1) % n;
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
    }
    if (!shuffled.some((r, i) => r === givers[i])) return shuffled;
  }
  return null;
}

/**
 * Admin: Randomly match everyone who hasn't picked yet, all at once.
 */
export async function adminAutoMatchRemaining(
  roundId: string
): Promise<{ error?: string; matched?: number }> {
  try {
    await requireAdminSession();
    const supabase = getSupabase();

    const { data: people } = await supabase
      .from("people")
      .select("id")
      .eq("secret_santa_opt_out", false);
    const participantIds = (people ?? []).map((p) => p.id);

    const { data: assignments } = await supabase
      .from("secret_santa_assignments")
      .select("giver_person_id, recipient_person_id")
      .eq("round_id", roundId);

    const rows = assignments ?? [];
    const assignedGivers = new Set(rows.map((r) => r.giver_person_id));
    const assignedRecipients = new Set(rows.map((r) => r.recipient_person_id));

    const remainingGivers = participantIds.filter((id) => !assignedGivers.has(id));
    const availableRecipients = participantIds.filter((id) => !assignedRecipients.has(id));

    if (remainingGivers.length === 0) {
      return { matched: 0 };
    }
    if (remainingGivers.length !== availableRecipients.length) {
      return { error: "Roster is out of sync — the number of people left to give and to receive doesn't match. Contact support." };
    }

    const matched = buildMatching(remainingGivers, availableRecipients);
    if (!matched) {
      return { error: "Couldn't find a valid random match for the remaining people. Try again, or assign the last few manually." };
    }

    const { error } = await supabase.from("secret_santa_assignments").insert(
      remainingGivers.map((giverId, i) => ({
        round_id: roundId,
        giver_person_id: giverId,
        recipient_person_id: matched[i],
        assigned_method: "auto_match" as AssignmentMethod,
      }))
    );

    if (error) return { error: error.message };

    revalidatePath("/admin");
    revalidatePath("/secret-santa");
    return { matched: remainingGivers.length };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Auto-match failed" };
  }
}

/**
 * Admin: Manually assign (or reassign) one giver's recipient.
 */
export async function adminManualAssign(
  roundId: string,
  giverPersonId: string,
  recipientPersonId: string
): Promise<{ error?: string }> {
  try {
    await requireAdminSession();
    const supabase = getSupabase();

    if (giverPersonId === recipientPersonId) {
      return { error: "A person can't be assigned to gift themselves." };
    }

    // Is the recipient already claimed by someone else this round?
    const { data: recipientTaken } = await supabase
      .from("secret_santa_assignments")
      .select("giver_person_id")
      .eq("round_id", roundId)
      .eq("recipient_person_id", recipientPersonId)
      .maybeSingle();

    if (recipientTaken && recipientTaken.giver_person_id !== giverPersonId) {
      return { error: "That person is already assigned to receive a gift from someone else. Unassign that pairing first." };
    }

    // Free up this giver's previous assignment, if any, then insert the new one.
    await supabase
      .from("secret_santa_assignments")
      .delete()
      .eq("round_id", roundId)
      .eq("giver_person_id", giverPersonId);

    const { error } = await supabase.from("secret_santa_assignments").insert({
      round_id: roundId,
      giver_person_id: giverPersonId,
      recipient_person_id: recipientPersonId,
      assigned_method: "manual" as AssignmentMethod,
    });

    if (error) return { error: error.message };

    revalidatePath("/admin");
    revalidatePath("/secret-santa");
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to assign" };
  }
}

/**
 * Admin: Remove a specific person's assignment, freeing both them (as giver)
 * and their recipient back into the available pool.
 */
export async function adminUnassign(
  roundId: string,
  giverPersonId: string
): Promise<{ error?: string }> {
  try {
    await requireAdminSession();
    const supabase = getSupabase();

    const { error } = await supabase
      .from("secret_santa_assignments")
      .delete()
      .eq("round_id", roundId)
      .eq("giver_person_id", giverPersonId);

    if (error) return { error: error.message };

    revalidatePath("/admin");
    revalidatePath("/secret-santa");
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to unassign" };
  }
}

/**
 * Admin: Let a person reveal their match again (new phone, or someone else
 * tapped their name). Keeps the pairing but gives it a fresh id, so whichever
 * device revealed it before can no longer see it, and unlocks the name.
 */
export async function adminResetReveal(
  roundId: string,
  giverPersonId: string
): Promise<{ error?: string }> {
  try {
    await requireAdminSession();
    const supabase = getSupabase();

    const { data: row } = await supabase
      .from("secret_santa_assignments")
      .select("id, recipient_person_id, assigned_method")
      .eq("round_id", roundId)
      .eq("giver_person_id", giverPersonId)
      .maybeSingle();

    if (!row) return { error: "That pairing no longer exists." };

    const { error: deleteError } = await supabase
      .from("secret_santa_assignments")
      .delete()
      .eq("id", row.id);
    if (deleteError) return { error: deleteError.message };

    const { error } = await supabase.from("secret_santa_assignments").insert({
      round_id: roundId,
      giver_person_id: giverPersonId,
      recipient_person_id: row.recipient_person_id,
      assigned_method: (row.assigned_method === "auto_match_seen" || row.assigned_method === "auto_match"
        ? "auto_match"
        : "manual") as AssignmentMethod,
    });

    if (error) {
      return { error: `The old pairing was removed but couldn't be re-created (${error.message}). Assign it again manually.` };
    }

    revalidatePath("/admin");
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to reset" };
  }
}
