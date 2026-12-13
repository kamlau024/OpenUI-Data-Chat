import { describe, expect, it } from "vitest";
import { createMasker } from "@/lib/observability/mask";

describe("createMasker", () => {
  const asked = "Email ana@example.com or call +55 11 91234-5678";
  const m = createMasker([asked]);

  it("masks emails and phone numbers in a question", () => {
    expect(m.question(asked)).toBe("Email [email] or call [phone]");
  });

  it.each(["(11) 91234-5678", "555-123-4567", "555.123.4567", "91234-5678", "+1 (415) 555-0123", "11912345678"])("masks the phone number %s", (phone) => {
    expect(createMasker([]).question(`call ${phone} please`)).toBe("call [phone] please");
  });

  it.each([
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
  });

  it("never masks numbers in answers that the visitor didn't type as contact details", () => {
    expect(m.echo("Sales were 13,591,643.70 (13591643.70)")).toBe("Sales were 13,591,643.70 (13591643.70)");
    expect(m.echo("Call 555-123-4567")).toBe("Call 555-123-4567");
  });
});
