import { expect, it, vi } from "vitest";
import { redact } from "@/server/agent/provider";

vi.mock("server-only", () => ({}));

it("scrubs tokens, contact details, financial IDs and addresses before unpaid inference", () => {
  const samples: [string, RegExp][] = [
    ["Use Bearer superSecretToken123 for me", /superSecretToken123/],
    ["Key " + "AQ." + "Ab8RN6SyntheticTokenValue999999", /AQ\.Ab8RN/],
    ["Key " + "gsk_" + "syntheticGroqKey1234567890", /gsk_/],
    ["Key " + "xai-" + "syntheticGrokKey1234567890", /xai-/],
    ["Key " + "sb_publishable_" + "1234567890abcdef", /sb_publishable_/],
    ["Key " + "sk-" + "proj-1234567890abcdef", /sk-proj-/],
    ["JWT " + "eyJ" + "hbGciOiJIUzI1NiJ9.payload.sig", /eyJhbG/],
    ["Email priya.sharma@example.com for veg dal", /priya\.sharma/],
    ["UPI ravi@oksbi", /ravi@oksbi/],
    ["Call +91 98765-43210 for biryani", /98765/],
    ["Phone 9876543210", /9876543210/],
    ["Aadhaar 1234 5678 9012", /1234 5678/],
    ["Card 4111 1111 1111 1111", /4111/],
    ["PAN ABCDE1234F", /ABCDE1234F/],
    ["Near 560001 show veg options", /560001/],
    ["OTP is 482910 and CVV 921", /482910|921/],
    ["My name is Priya Sharma, show spicy veg dal", /Priya|Sharma/],
    ["Flat 402B show dal", /402B/],
    ["Deliver to 12 MG Road, Koramangala, Bengaluru", /MG Road|Koramangala/],
    ["My password is secret-value", /secret-value/],
  ];
  for (const [input, leaked] of samples) {
    const out = redact(input);
    expect(out, input).toContain("[private]");
    expect(out, input).not.toMatch(leaked);
  }
  expect(redact("My name is Priya Sharma, show spicy veg dal")).toContain(
    "show spicy veg dal",
  );
  expect(
    redact("My address is 42 MG Road, Pune 411001, phone 9876543210"),
  ).toBe("[private]");
});

it("preserves legitimate English and Hinglish food queries", () => {
  const foodQueries = [
    "Show me spicy vegetarian biryani under ₹400 within 30 minutes, no peanuts",
    "₹300 ke andar kuch veg dikhao, fast delivery please",
    "Add 2 flatbreads and desk-lunch special",
    "Can I pay by UPI?",
    "South Indian house special under 500",
  ];
  for (const query of foodQueries) expect(redact(query)).toBe(query);
});
