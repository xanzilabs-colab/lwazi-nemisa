export const PLAIN: Record<string, string> = {
  flagfee: "It asks you to pay a fee. Real bursaries, learnerships and jobs do not charge you to apply.",
  flagsendid: "It asks you to send your ID, banking details, PIN or OTP before you have applied officially.",
  flagpayacct: "It asks you to pay into a personal bank account, e-wallet or through an agent.",
  flagtoogood: "It guarantees a job, funding or placement, which no real provider can promise.",
  flagwhatsapp: "The only way to apply is through WhatsApp or a private chat.",
  flagfreemail: "It uses a free email address (like Gmail) instead of an organisation address.",
  flagurgency: "It pressures you to act fast.",
  flagnoexp: "It says no experience or qualification is needed, for a well-paid job.",
  flagabroad: "It offers work overseas, which is a common route for trafficking scams.",
  flagmoneyemoji: "It leans on money emojis and big promises.",
  flagagent: "It tells you to deal with an agent or a person, not the organisation.",
};

const HARD_FLAGS = new Set(["flagfee", "flagsendid", "flagpayacct", "flagtoogood"]);

export function getOfflineVerdict(flags: string[]) {
  const orderedFlags = [...new Set(flags)].filter((flag) => PLAIN[flag]);
  const hardFlags = orderedFlags.filter((flag) => HARD_FLAGS.has(flag));
  const verdict = hardFlags.length ? "suspicious" : "needs_verification";
  const reasons = hardFlags.length
    ? hardFlags.map((flag) => PLAIN[flag])
    : orderedFlags.map((flag) => PLAIN[flag]);
  return {
    verdict,
    reasons: reasons.length
      ? reasons
      : ["Lwazi cannot confirm this from the poster alone. Check it on the organisation's official website."],
  } as const;
}
