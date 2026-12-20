export const AWARD_REASON_MAX = 140;
export const AWARD_NAME_MAX = 60;

export interface AwardCategory {
  slug: string;
  title: string;
  /** What the award recognises; some awards are just a title. */
  blurb: string | null;
  verse: string | null;
  /** Pair awards ask for two people. */
  pair?: boolean;
  /** A lighter-hearted award: shown with a wink. */
  fun?: boolean;
  emoji: string;
}

/** The BURP Awards 2026, in the order of the official list. */
export const AWARD_CATEGORIES: AwardCategory[] = [
  {
    slug: "mary",
    title: "The Mary Award",
    emoji: "🕯️",
    blurb: "The most consistent member — faithfully shows up, takes part regularly and rarely misses a Bible study.",
    verse: "Luke 10:39",
  },
  {
    slug: "berean",
    title: "The Berean Award",
    emoji: "📜",
    blurb: "The one who checks everything against Scripture, always asks “Where is it in the Bible?” and keeps us rooted in the Word.",
    verse: "Acts 17:11",
  },
  {
    slug: "thomas",
    title: "The Thomas Award",
    emoji: "🔍",
    blurb: "The most inquisitive member — asks the hard questions, challenges assumptions and wants biblical evidence.",
    verse: "John 20:24–29",
  },
  {
    slug: "barnabas",
    title: "The Barnabas Award",
    emoji: "🤝",
    blurb: "The most encouraging member — motivates others, checks up on people and cheers everyone along their journey.",
    verse: "Acts 4:36–37",
  },
  {
    slug: "timothy",
    title: "The Timothy Award",
    emoji: "🌱",
    blurb: "The youngest or newest member who has shown remarkable growth, enthusiasm, commitment and involvement.",
    verse: "1 Timothy 4:12",
  },
  {
    slug: "evangelist",
    title: "The Evangelist Award",
    emoji: "📣",
    blurb: "The member who has invited and brought the most people into the BURP community.",
    verse: "2 Timothy 4:5",
  },
  {
    slug: "martha",
    title: "The Martha Award",
    emoji: "🍽️",
    blurb: "The most dedicated server — always willing to help and make sure everyone is comfortable, especially at hangouts.",
    verse: "Luke 10:38–42",
  },
  { slug: "facilitator", title: "Facilitator of the Year", emoji: "🎙️", blurb: "The facilitator who led us best this year.", verse: null },
  { slug: "unofficial-admin", title: "The Unofficial Admin Award", emoji: "🗝️", blurb: "Not an admin — but you’d never know it.", verse: null },
  { slug: "most-influential", title: "The Most Influential Member", emoji: "✨", blurb: "The member whose voice and example shaped the group most.", verse: null },
  {
    slug: "paul-and-barnabas",
    title: "The Paul and Barnabas Award",
    emoji: "👥",
    blurb: "The best pair — two members who connect, collaborate, back each other up and always seem to be on the same wavelength.",
    verse: "Acts 13:2–3",
    pair: true,
  },
  { slug: "best-ship", title: "The Best Ship Award", emoji: "💞", blurb: "The pairing the group can’t stop shipping.", verse: null, pair: true, fun: true },
  { slug: "i-am-admin", title: "Most “I am admin” Admin", emoji: "👑", blurb: "The admin who never lets you forget it.", verse: null, fun: true },
  { slug: "cooperative-reader", title: "Most Cooperative Bible Reader", emoji: "📖", blurb: "Always ready when it’s their turn to read.", verse: null, fun: true },
  { slug: "frequent-sleeper", title: "Most Frequent Sleeper (on the calls)", emoji: "😴", blurb: "Present on the call. Present in spirit. Eyes… debatable.", verse: null, fun: true },
];

export const AWARD_BY_SLUG = new Map(AWARD_CATEGORIES.map((c) => [c.slug, c]));

/** A name offered while typing: members' account names come first. */
export interface AwardSuggestion {
  name: string;
  /** Has a BURP account. */
  member: boolean;
}

/** nominating → (admin shortlists) → voting → closed. */
export type AwardPhase = "nominating" | "voting" | "closed";

/** Someone's nomination for one award. */
export interface MyAwardVote {
  nominee: string;
  partner: string | null;
  reason: string | null;
}

/** One person (or pair) on an award's shortlist. */
export interface AwardFinalist {
  id: string;
  names: string[];
}

/** Someone's vote for one award. */
export interface MyFinalistVote {
  finalistId: string;
  reason: string | null;
}

export type AwardBallot =
  | { signedIn: false; phase: AwardPhase }
  | {
      signedIn: true;
      phase: AwardPhase;
      /** Name suggestions while nominating. */
      suggestions: AwardSuggestion[];
      nominations: Record<string, MyAwardVote>;
      /** Shortlists by award slug (filled once voting opens). */
      finalists: Record<string, AwardFinalist[]>;
      votes: Record<string, MyFinalistVote>;
      nominatorCount: number;
      voterCount: number;
    };

/** One nominee (or pair) in a category's results. */
export interface AwardStanding {
  key: string;
  names: string[];
  votes: number;
  reasons: string[];
}

export interface AwardResult {
  slug: string;
  totalVotes: number;
  standings: AwardStanding[];
}

/** A distinct typed name, for spotting and merging spelling variants. */
export interface AdminAwardName {
  /** Spelling key (no capitals, spaces or punctuation), after merges. */
  key: string;
  /** How it's shown in results. */
  name: string;
  /** Times it was typed, across all awards. */
  votes: number;
  /** The different ways voters typed it. */
  spellings: string[];
  /** Spelling keys merged into this one (each can be undone). */
  mergedFrom: string[];
  /** Keys of other names that look like the same person. */
  similar: string[];
}

export interface AdminAwards {
  phase: AwardPhase;
  nominatorCount: number;
  voterCount: number;
  /** Nomination counts per award (typed names, merged). */
  nominations: AwardResult[];
  /** Shortlists by award slug. */
  finalists: Record<string, AwardFinalist[]>;
  /** Vote counts per award; standing keys are finalist ids. */
  results: AwardResult[];
  names: AdminAwardName[];
}
