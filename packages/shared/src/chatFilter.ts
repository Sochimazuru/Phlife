// Basic chat safety filter. Server-side is authoritative; the client runs it only to show feedback early.
import { CHAT_MAX } from "./protocol";

// Kept deliberately short: common English profanity. Extend via moderation config, not code, later.
const BLOCKED_WORDS = ["fuck", "motherfucker", "fck", "shit", "bullshit", "bitch", "bastard", "asshole", "dick", "pussy", "cunt", "whore", "slut", "nigger", "faggot"];

const SUFFIXES = ["s", "es", "ed", "er", "ers", "ing", "y"];

const LEET:Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s" };

export type FilterResult = { ok: true; text: string } | { ok: false; reason: "empty" | "too_long" | "link" | "contact" };

// Control and invisible/bidi characters (matching them is the point).
// eslint-disable-next-line no-control-regex
const CONTROL = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]", "g");

export function filterChat(raw: string): FilterResult {
  const text = raw.replace(CONTROL, "").replace(/\s+/g, " ").trim();
  if (!text) return { ok: false, reason: "empty" };
  if ([...text].length > CHAT_MAX) return { ok: false, reason: "too_long" };
  if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|ng|net|org|io|app|link|xyz)\b)/i.test(text)) return { ok: false, reason: "link" };
  // Phone numbers and similar contact details: 7+ digits once separators are removed.
  if (/\d{7,}/.test(text.replace(/[\s().+-]/g, ""))) return { ok: false, reason: "contact" };
  return { ok: true, text: maskProfanity(text) };
}

function maskProfanity(text: string): string {
  return text.replace(/[\p{L}\p{N}@$]+/gu, (word) => {
    const norm = word
      .toLowerCase()
      .split("")
      .map((c) => LEET[c] ?? c)
      .join("");
    // Whole-word match (plus simple suffixes) avoids masking innocent words such as the name "Dickson".
    const hit = BLOCKED_WORDS.some((b) => norm === b || SUFFIXES.some((s) => norm === b + s));
    return hit ? "*".repeat([...word].length) : word;
  });
}

export const FILTER_MESSAGES: Record<Exclude<FilterResult, { ok: true }>["reason"], string> = {
  empty: "Message is empty.",
  too_long: `Messages can be at most ${CHAT_MAX} characters.`,
  link: "Links aren't allowed in chat.",
  contact: "For your safety, phone numbers and contact details aren't allowed in chat.",
};
