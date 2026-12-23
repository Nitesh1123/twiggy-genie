import { expect, test } from "@playwright/test";
import {
  filterRelevantVoices,
  isApprovalLikeTranscript,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  mapRecognitionError,
  MAX_CHAT_MESSAGE_LENGTH,
  mergeTranscriptIntoDraft,
  sanitizeSpokenReply,
  selectBestVoice,
} from "../../../src/components/ordering/speech";

test.describe("Voice ordering contracts, safety sanitization, and permission discipline", () => {
  test("sanitizes completed assistant replies and excludes traces, secrets, UUIDs, and delivery addresses", () => {
    const spoken = sanitizeSpokenReply(
      {
        role: "assistant",
        streaming: false,
        content:
          "Added Pav Bhaji for ₹272 via add_to_cart (nonce 11111111-2222-4333-8444-555555555555). Deliver to 42 Linking Road, Bandra West. Token bearer secret-xyz-123.",
      },
      { deliveryAddress: "42 Linking Road, Bandra West" },
    );

    expect(spoken).toContain("272 rupees");
    expect(spoken).toContain("your saved delivery address");
    expect(spoken).not.toContain("42 Linking Road, Bandra West");
    expect(spoken).not.toContain("add_to_cart");
    expect(spoken).not.toContain("11111111-2222-4333-8444-555555555555");
    expect(spoken).not.toContain("secret-xyz-123");

    const punctuated = sanitizeSpokenReply({
      role: "assistant",
      streaming: false,
      content:
        "Highest rated match · Pani Puri, ₹136, about 29 min. Total ₹2,145.",
    });
    expect(punctuated).toBe(
      "Highest rated match, Pani Puri, 136 rupees, about 29 min. Total 2,145 rupees.",
    );

    // Never speak streaming drafts or user turns
    expect(
      sanitizeSpokenReply({
        role: "assistant",
        streaming: true,
        content: "Half-streamed reply",
      }),
    ).toBe("");
    expect(
      sanitizeSpokenReply({
        role: "user",
        streaming: false,
        content: "Show spicy veg",
      }),
    ).toBe("");
  });

  test("maps browser speech recognition errors and distinguishes cancellation from failures", () => {
    expect(mapRecognitionError("aborted")).toBeNull();
    expect(mapRecognitionError("not-allowed")?.kind).toBe("permission_denied");
    expect(mapRecognitionError("service-not-allowed")?.kind).toBe(
      "permission_denied",
    );
    expect(mapRecognitionError("no-speech")?.kind).toBe("timeout");
    expect(mapRecognitionError("network")?.kind).toBe("network");
    expect(mapRecognitionError("audio-capture")?.kind).toBe("audio_capture");
    expect(mapRecognitionError("language-not-supported")?.kind).toBe(
      "language_unsupported",
    );
    expect(mapRecognitionError("unexpected-code")?.kind).toBe("unknown");
  });

  test("flags approval-like transcripts while passing normal Hinglish and Indian English ordering requests", () => {
    expect(isApprovalLikeTranscript("Confirm order")).toBe(true);
    expect(isApprovalLikeTranscript("Approve high value order")).toBe(true);
    expect(isApprovalLikeTranscript("Haan confirm kar do")).toBe(true);
    expect(isApprovalLikeTranscript("Cancel my order")).toBe(true);

    expect(
      isApprovalLikeTranscript("Teen hundred ke andar spicy veg dikhao"),
    ).toBe(false);
    expect(isApprovalLikeTranscript("Do paneer rolls add kar do")).toBe(false);
    expect(isApprovalLikeTranscript("Mera order kahan hai?")).toBe(false);
  });

  test("merges transcripts safely into existing drafts within server character limits", () => {
    expect(
      mergeTranscriptIntoDraft("", "  Teen hundred ke andar   spicy veg  "),
    ).toBe("Teen hundred ke andar spicy veg");
    expect(mergeTranscriptIntoDraft("Show veg", "under 300 in Bengaluru")).toBe(
      "Show veg under 300 in Bengaluru",
    );
    expect(
      mergeTranscriptIntoDraft("", "a".repeat(MAX_CHAT_MESSAGE_LENGTH + 50))
        .length,
    ).toBe(MAX_CHAT_MESSAGE_LENGTH);
  });

  test("selects preferred Indian English and Hindi voices cleanly and detects browser capability safely", () => {
    const fakeVoices = [
      { name: "French Voice", lang: "fr-FR", voiceURI: "fr", default: false },
      { name: "US English", lang: "en-US", voiceURI: "en-us", default: true },
      {
        name: "India English",
        lang: "en-IN",
        voiceURI: "en-in",
        default: false,
      },
      { name: "Hindi India", lang: "hi-IN", voiceURI: "hi-in", default: false },
    ] as SpeechSynthesisVoice[];

    expect(selectBestVoice(fakeVoices, "en-IN")?.voiceURI).toBe("en-in");
    expect(selectBestVoice(fakeVoices, "hi-IN")?.voiceURI).toBe("hi-in");
    expect(selectBestVoice(fakeVoices, "en-IN", "en-us")?.voiceURI).toBe(
      "en-us",
    );
    expect(filterRelevantVoices(fakeVoices).map((v) => v.voiceURI)).toEqual([
      "en-in",
      "hi-in",
      "en-us",
    ]);

    expect(isSpeechRecognitionSupported({} as Window)).toBe(false);
    expect(
      isSpeechRecognitionSupported({
        webkitSpeechRecognition: function FakeCtor() {},
      } as unknown as Window),
    ).toBe(true);
    expect(isSpeechSynthesisSupported({} as Window)).toBe(false);
  });

  test("never requests microphone access or starts speech recognition on page load", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const w = window as unknown as {
        __micCalls?: number;
        __speechStarts?: number;
        SpeechRecognition?: unknown;
      };
      w.__micCalls = 0;
      w.__speechStarts = 0;
      w.SpeechRecognition = class MockRecognition {
        start() {
          w.__speechStarts = (w.__speechStarts ?? 0) + 1;
        }
        stop() {}
        abort() {}
      };
      if (navigator.mediaDevices) {
        navigator.mediaDevices.getUserMedia = async () => {
          w.__micCalls = (w.__micCalls ?? 0) + 1;
          throw new Error("Unexpected getUserMedia on page load");
        };
      }
    });

    for (const route of ["/", "/preferences", "/login"]) {
      await page.goto(route);
      const counts = await page.evaluate(() => {
        const w = window as unknown as {
          __micCalls?: number;
          __speechStarts?: number;
        };
        return {
          micCalls: w.__micCalls ?? 0,
          speechStarts: w.__speechStarts ?? 0,
        };
      });
      expect(counts.micCalls).toBe(0);
      expect(counts.speechStarts).toBe(0);
    }
  });
});
