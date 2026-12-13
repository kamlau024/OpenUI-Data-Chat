import { describe, expect, it } from "vitest";
import { createMasker } from "@/lib/observability/mask";

describe("createMasker", () => {
  const asked = "Email ana@example.com or call +55 11 91234-5678";
  const m = createMasker([asked]);

  it("masks emails and phone numbers in a question", () => {
    expect(m.question(asked)).toBe("Email [email] or call [phone]");
  });

  it.each([
    "(11) 91234-5678", "555-123-4567", "555.123.4567", "91234-5678", "+1 (415) 555-0123", "11912345678",
    "1-415-555-2671", "415/555/2671", "415–555–2671", "07700 900123", "01 23 45 67 89", "0041 44 668 18 00", "415 555 2671",
  ])("masks the phone number %s", (phone) => {
    expect(createMasker([]).question(`call ${phone} please`)).toBe("call [phone] please");
  });

  it("masks contact details next to punctuation, years and each other", () => {
    const { question } = createMasker([]);
    expect(question("415-555-2671, thanks")).toBe("[phone], thanks");
    expect(question("4155552671,")).toBe("[phone],");
    expect(question("+33 1 23 45 67 89")).toBe("[phone]");
    expect(question("it's 4 1 5 5 5 5 2 6 7 1 ok")).toBe("it's [phone] ok");
    expect(createMasker(["4155552671"]).echo("4 1 5 5 5 5 2 6 7 1")).toBe("[phone]");
    expect(question("in 2017 415-555-2671 415-555-9999.")).toBe("in 2017 [phone] [phone].");
    expect(question("josé@example.com, ana@exämple.com")).toBe("[email], [email]");
    expect(question("my phone is 3456-7890")).toBe("my phone is [phone]");
  });

  it.each([
    "between 1000-2000",
    "prices 1000-5000",
    "buckets 100 500 1000 5000",
    "growth +12.5 - 13.25",
    "more than +20 000 000",
    "a ratio of 0.123456789",
    "orders from 2017-01-01 2018-08-31",
    "sales in 2017",
    "from 2017-01-01 to 2018-08-31",
    "from 01-01-2017 to 31-08-2018",
    "compare 2017-2018",
    "top 10 2017 2018",
    "orders above 13,591,643.70",
    "orders above 13.591.643,70",
    "orders above 13591643.70",
    "top 10 of 99441",
    "order e481f51cbdc54678b7cc49136f2d6af7",
  ])("leaves %s alone", (q) => {
    expect(createMasker([q]).question(q)).toBe(q);
  });

  it("repeats the masking where the same text reappears, however it is written", () => {
    expect(m.echo("Hi ana@example.com")).toBe("Hi [email]");
    expect(m.echo("Hi ANA@example.com")).toBe("Hi [email]");
    expect(m.echo("where phone = '5511912345678'")).toBe("where phone = '[phone]'");
    expect(m.echo("call (11) 91234-5678")).toBe("call [phone]");
    const us = createMasker(["415-555-2671"]);
    expect(us.echo("(415) 555-2671 or +1 415 555 2671 or 4155552671")).toBe("[phone] or [phone] or [phone]");
  });

  it("masks unusual and over-long email addresses whole", () => {
    const { question } = createMasker([]);
    for (const email of ["o'brien@example.com", "a!b#c@example.com", `${"x".repeat(90)}@example.com`, `ana@${"y".repeat(70)}.com`, "ana@mail.example.com.br"]) {
      expect(question(`write to ${email}.`)).toBe("write to [email].");
    }
  });

  it("masks a known number glued to other text", () => {
    const us = createMasker(["415-555-2671"]);
    expect(us.echo("tel4155552671 AS p4155552671, 4155552671.00, 415_555_2671")).not.toMatch(/2671/);
  });

  it("masks every email in an answer: this data has none, so it came from a visitor", () => {
    expect(createMasker([]).echo("where e like '%bob@example.com%'")).toBe("where e like '%[email]%'");
  });

  it("never masks numbers in answers that the visitor didn't type as contact details", () => {
    expect(m.echo("Sales were 13,591,643.70 (13591643.70)")).toBe("Sales were 13,591,643.70 (13591643.70)");
    expect(m.echo("Call 555-123-4567")).toBe("Call 555-123-4567");
  });

  it("stays fast on hostile input, at twice the most a request can carry", () => {
    const started = performance.now();
    const long = ["a".repeat(40_000), "a@".repeat(20_000), "1 ".repeat(20_000), "1-".repeat(20_000), "a.".repeat(20_000)];
    const many = Array.from({ length: 20 }, (_, i) => Array.from({ length: 60 }, (_, j) => `u${i}x${j}@ex.com`).join(" "));
    const masker = createMasker([...long, ...many]);
    for (let i = 0; i < 12_500; i++) masker.echo("sao paulo 04538-133 some ordinary cell");
    expect(performance.now() - started).toBeLessThan(1500);
  });
});
