// Every pattern here is linear: visitors choose the text, and a slow one would hold up everyone else.
const EMAIL = /(?<![\p{L}\p{N}_.+-])[\p{L}\p{N}_.+-]{1,64}@[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63})+/gu;

/** Digits with phone-like punctuation between them, not part of a word or a longer decimal number. */
const DIGIT_RUN = /(?<![\p{L}\p{N}_]|\d[.,])[+(]?\d[\d\s().+/‐-―-]{4,}\d(?![\p{L}\p{N}_]|[.,]\d)/gu;

const CONTACT_WORD = /\b(?:call|phone|tel|telephone|mobile|cell|whatsapp|fone|telefone|celular|ligue|ligar)\b[^\d+(]{0,20}$/iu;
const DATE = /(?<!\d)(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})(?!\d)/;
const MAX_PHONE_CHARS = 30;
const MIN_DIGITS = 8;
const MAX_DIGITS = 15;

const digitsOf = (text: string) => text.replace(/\D/g, "");
const isYear = (group: string) => /^(?:19|20)\d\d$/.test(group);

/** Whether digits in a question are shaped like a phone number rather than a date, a range or an amount. */
function looksLikePhone(text: string, before: string): boolean {
  const digits = digitsOf(text);
  const groups = text.split(/\D+/).filter(Boolean);
  const international = text.startsWith("+") || digits.startsWith("00");
  if (DATE.test(text) || groups[0] === "0") return false;
  if (groups.length > 1 && groups.slice(-2).every(isYear)) return false;
  if (CONTACT_WORD.test(before)) return true;
  if (international) return digits.length >= 10;
  if (/^\(\d{2,4}\)/.test(text)) return true;
  if (digits.startsWith("0")) return digits.length >= 9 && digits.length <= 11; // national numbers; amounts never start with 0
  if (groups.length === 1) return digits.length >= 10 && digits.length <= 13;
  if (groups.every((g) => Number(g) % 5 === 0)) return false; // "100 500 1000", "10000-50000"
  if (/^9\d{4}[-\s]\d{4}$/.test(text)) return true; // Brazilian mobile without its area code
  return digits.length >= 10 && digits.length <= 13 && groups.every((g) => g.length <= 5) && groups.at(-1)!.length === 4;
}

/** Replaces each stretch of digits that `isPhone` accepts, preferring the longest, and reports what it replaced. */
function replacePhones(text: string, isPhone: (candidate: string, before: string) => boolean): string {
  return text.replace(DIGIT_RUN, (run: string, offset: number) => {
    const words = [...run.matchAll(/\S+/g)].map((w) => ({ start: w.index, end: w.index + w[0].length }));
    let out = "";
    let copied = 0;
    for (let i = 0; i < words.length; i++) {
      const { start } = words[i];
      let last = i;
      while (last + 1 < words.length && words[last + 1].end - start <= MAX_PHONE_CHARS) last++;
      for (; last >= i; last--) {
        const candidate = run.slice(start, words[last].end);
        const count = digitsOf(candidate).length;
        if (count < MIN_DIGITS) break;
        if (count > MAX_DIGITS || !/^[+(]?\d[^]*\d$/.test(candidate)) continue;
        if (!isPhone(candidate, text.slice(Math.max(0, offset + start - 40), offset + start))) continue;
        out += `${run.slice(copied, start)}[phone]`;
        copied = words[last].end;
        i = last;
        break;
      }
    }
    return out + run.slice(copied);
  });
}

/** The same number may be repeated with or without its country code. */
function phoneForms(digits: string): string[] {
  const bare = digits.replace(/^00/, "");
  return [digits, bare, ...[1, 2, 3].map((n) => bare.slice(n)).filter((d) => d.length >= 9)];
}

export type Masker = {
  question(text: string): string;
  echo(text: string): string;
  /** For number cells: a phone number the visitor typed can come back as a plain number. */
  echoNumber(value: number): number | "[phone]";
};

/**
 * Hides contact details visitors type. `question` finds them by shape.
 * `echo` replaces only what was found in the questions, for text the model or
 * the data produced: a sales total can look like a phone number.
 */
export function createMasker(questions: string[]): Masker {
  const emails = new Set<string>();
  const phones = new Set<string>();

  const question = (text: string) =>
    replacePhones(
      text.replace(EMAIL, (m) => {
        emails.add(m.toLowerCase());
        return "[email]";
      }),
      (candidate, before) => {
        if (!looksLikePhone(candidate, before)) return false;
        for (const form of phoneForms(digitsOf(candidate))) phones.add(form);
        return true;
      },
    );
  for (const q of questions) question(q);

  const isKnownPhone = (candidate: string) => phoneForms(digitsOf(candidate)).some((form) => phones.has(form));

  return {
    question,
    echo(text) {
      const noEmails = emails.size ? text.replace(EMAIL, (m) => (emails.has(m.toLowerCase()) ? "[email]" : m)) : text;
      return phones.size ? replacePhones(noEmails, isKnownPhone) : noEmails;
    },
    echoNumber: (value) => (phones.size && Number.isInteger(value) && phones.has(String(Math.abs(value))) ? "[phone]" : value),
  };
}
