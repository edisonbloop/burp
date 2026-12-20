/** BURP Wrapped: a year on BURP, for the community and for one member. */

export interface WrappedCommunity {
  year: number;
  members: number;
  newMembers: number;
  reflections: number;
  words: number;
  reflectors: number;
  anonymousReflections: number;
  /** Day of the One Year Bible plan we've reached, and books covered so far. */
  planDay: number;
  booksSoFar: number;
  busiestMonth: string | null;
  topBook: { name: string; count: number } | null;
  stones: number;
  libraryPieces: number;
  birthdayCards: number;
  birthdayMessages: number;
  gatheringGuests: number;
  sharehouseNeeds: number;
}

/** A playful label for how someone used BURP this year. */
export interface WrappedPersona {
  title: string;
  emoji: string;
  line: string;
}

export interface WrappedMe {
  firstName: string;
  joinedMonth: string | null;
  reflections: number;
  words: number;
  daysReflected: number;
  longestStreak: number;
  longestReflectionWords: number;
  books: number;
  topBook: { name: string; count: number } | null;
  firstReflection: { date: string; passage: string | null } | null;
  busiestMonth: string | null;
  /** 1 = most reflections of anyone. Null when they haven't reflected. */
  rank: number | null;
  reflectors: number;
  comments: number;
  libraryPieces: number;
  awardsVoted: number;
  joinedSecretSanta: boolean;
  persona: WrappedPersona;
}

export interface Wrapped {
  community: WrappedCommunity;
  me: WrappedMe | null;
  signedIn: boolean;
}
