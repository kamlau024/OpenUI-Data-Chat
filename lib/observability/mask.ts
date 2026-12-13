const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/**
 * Phone-shaped text in a question: a leading +, an area code in brackets,
 * dash/dot/space groups ending in four digits, or 10–13 digits in a row.
 * Dates, years and grouped money don't have these shapes.
 */
const PHONE = new RegExp(
  [
    String.raw`\+\d[\d\s().-]{6,}\d`,
    String.raw`\(\d{2,4}\)\s?\d[\d\s-]{5,}\d`,
    String.raw`(?<![\d.,-])\d{2,5}[-.\s]\d{3,5}[-.\s]\d{4}(?![\d,]|[.-]\d)`,
    String.raw`(?<![\d.,-])\d{4,5}-\d{4}(?![\d,]|[.-]\d)`,
    String.raw`(?<![\w.,-])\d{10,13}(?![\w,]|[.-]\d)`,
  ].join("|"),
  "g",
);

const digitsOf = (text: string) => text.replace(/\D/g, "");
const isYear = (group: string) => /^(19|20)\d\d$/.test(group);

/** "2017-2018" and "10 2017 2018" are shaped like phone numbers but aren't. */
function looksLikeYears(match: string): boolean {
  const lastTwo = match.split(/\D+/).filter(Boolean).slice(-2);
  return lastTwo.length === 2 && lastTwo.every(isYear);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Hides contact details visitors type. `question` finds them by shape.
 * `echo` replaces only what was found in the questions, for text the model or
 * the data produced: a sales total can look like a phone number.
 */
export function createMasker(questions: string[]): { question(text: string): string; echo(text: string): string } {
  const found = new Map<string, "[email]" | "[phone]">();

  const question = (text: string) =>
    text
      .replace(EMAIL, (m) => {
        found.set(m, "[email]");
        return "[email]";
      })
      .replace(PHONE, (m) => {
        if (looksLikeYears(m)) return m;
        found.set(m, "[phone]");
        const digits = digitsOf(m);
        if (digits.length >= 8) found.set(digits, "[phone]"); // the model may drop the separators
        return "[phone]";
      });

  for (const q of questions) question(q);
  // Longest first, so a short match never splits a longer one.
  const known = [...found].sort(([a], [b]) => b.length - a.length);

  return {
    question,
    echo: (text) => known.reduce((t, [secret, label]) => t.replace(new RegExp(escape(secret), "gi"), label), text),
  };
}
