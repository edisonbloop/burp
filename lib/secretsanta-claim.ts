import { createHmac, timingSafeEqual } from "crypto";
import type { AssignmentMethod } from "@/types/secretsanta";

/**
 * Secret Santa has no sign-in: a person taps their own name and sees who
 * they're gifting. The device that did so is remembered with this cookie —
 * the assignment's id signed with a server-only secret — so only that device
 * can see the match again. Deleting or resetting the assignment (which gives
 * it a new id) invalidates the cookie.
 */
export const CLAIM_COOKIE = "ss_claim";
export const CLAIM_MAX_AGE_S = 90 * 24 * 60 * 60;

function getSecret(): string | null {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.ADMIN_PASSWORD ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    null
  );
}

function sign(assignmentId: string, secret: string): string {
  return createHmac("sha256", secret).update(`burp-secret-santa:${assignmentId}`).digest("hex");
}

export function createClaimToken(assignmentId: string): string | null {
  const secret = getSecret();
  if (!secret) return null;
  return `${assignmentId}.${sign(assignmentId, secret)}`;
}

/** Returns the assignment id the token vouches for, or null if it isn't genuine. */
export function readClaimToken(token: string | null | undefined): string | null {
  const secret = getSecret();
  if (!secret || !token) return null;

  const [assignmentId, signature, ...rest] = token.split(".");
  if (!assignmentId || !signature || rest.length > 0) return null;

  const expected = Buffer.from(sign(assignmentId, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return assignmentId;
}

/** Has the giver already revealed this match (so their name is locked)? */
export function isSeen(method: AssignmentMethod): boolean {
  return method === "self_pick" || method === "auto_match_seen" || method === "manual_seen";
}

/**
 * Pick a random recipient for `me` from everyone not yet claimed.
 *
 * Plain random picking can strand the last person: if everyone else has
 * picked and the only unclaimed recipient is that last person, they have
 * nobody to gift. To prevent it, when exactly one other person is still to
 * pick and nobody is gifting them yet, `me` must take them.
 */
export function chooseRecipient(
  me: string,
  participantIds: string[],
  assignedGivers: Set<string>,
  takenRecipients: Set<string>
): string | null {
  const candidates = participantIds.filter((id) => id !== me && !takenRecipients.has(id));
  if (candidates.length === 0) return null;

  const othersStillToPick = participantIds.filter((id) => id !== me && !assignedGivers.has(id));
  if (othersStillToPick.length === 1 && candidates.includes(othersStillToPick[0])) {
    return othersStillToPick[0];
  }

  return candidates[Math.floor(Math.random() * candidates.length)];
}
