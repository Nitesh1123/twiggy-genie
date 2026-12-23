/**
 * Browser-native Web Speech API adapter, safety sanitizer, and locale metadata.
 *
 * Uses standard browser SpeechRecognition (including webkitSpeechRecognition)
 * and SpeechSynthesis without paid speech APIs, external keys, or raw audio
 * persistence. All transcripts remain plain text entering the existing
 * /api/chat conversation pipeline only after explicit user send.
 */
import type { ChatTurn } from "./types";

export type SpeechLocale = "en-IN" | "hi-IN";

export const SPEECH_LOCALES: readonly {
  code: SpeechLocale;
  label: string;
  shortLabel: string;
  hint: string;
}[] = [
  {
    code: "en-IN",
    label: "English (India)",
    shortLabel: "EN-IN",
    hint: "Indian English and light mixed Hinglish where supported by your browser.",
  },
  {
    code: "hi-IN",
    label: "Hindi (India)",
    shortLabel: "HI-IN",
    hint: "Hindi and Hindi-dominant mixed requests where supported by your browser.",
  },
] as const;

export const MAX_CHAT_MESSAGE_LENGTH = 600;
export const VOICE_INACTIVITY_TIMEOUT_MS = 15_000;

export interface BrowserSpeechAlternative {
  readonly transcript: string;
  readonly confidence?: number;
}

export interface BrowserSpeechResult {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: BrowserSpeechAlternative | undefined;
}

export interface BrowserSpeechResultList {
  readonly length: number;
  readonly [index: number]: BrowserSpeechResult | undefined;
}

export interface BrowserSpeechRecognitionEvent {
  readonly resultIndex: number;
  readonly results: BrowserSpeechResultList;
}

export interface BrowserSpeechRecognitionErrorEvent {
  readonly error: string;
  readonly message?: string;
}

export interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type BrowserSpeechRecognitionConstructor =
  new () => BrowserSpeechRecognition;

type SpeechWindow = Window & {
  SpeechRecognition?: BrowserSpeechRecognitionConstructor;
  webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
  SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance;
};

export function getSpeechRecognitionConstructor(
  win: Window | undefined = typeof window !== "undefined" ? window : undefined,
): BrowserSpeechRecognitionConstructor | null {
  if (!win) return null;
  const sw = win as SpeechWindow;
  const ctor = sw.SpeechRecognition ?? sw.webkitSpeechRecognition;
  return typeof ctor === "function" ? ctor : null;
}

export function isSpeechRecognitionSupported(
  win: Window | undefined = typeof window !== "undefined" ? window : undefined,
): boolean {
  return getSpeechRecognitionConstructor(win) !== null;
}

export function isSpeechSynthesisSupported(
  win: Window | undefined = typeof window !== "undefined" ? window : undefined,
): boolean {
  if (!win) return false;
  const sw = win as SpeechWindow;
  const synth = sw.speechSynthesis;
  return (
    Boolean(synth) &&
    typeof synth.speak === "function" &&
    typeof synth.cancel === "function" &&
    typeof sw.SpeechSynthesisUtterance === "function"
  );
}

export type RecognitionErrorKind =
  | "permission_denied"
  | "audio_capture"
  | "timeout"
  | "network"
  | "language_unsupported"
  | "unsupported"
  | "empty"
  | "unknown";

export interface MappedRecognitionError {
  kind: RecognitionErrorKind;
  message: string;
  canRetry: boolean;
}

export function mapRecognitionError(
  errorCode: string,
): MappedRecognitionError | null {
  switch (errorCode) {
    case "aborted":
      return null;
    case "not-allowed":
    case "service-not-allowed":
      return {
        kind: "permission_denied",
        message:
          "Microphone permission was denied or blocked. Allow microphone access in your browser site settings, or type your message below.",
        canRetry: true,
      };
    case "audio-capture":
      return {
        kind: "audio_capture",
        message:
          "No working microphone was found. Check your device audio input, or keep typing below.",
        canRetry: true,
      };
    case "no-speech":
      return {
        kind: "timeout",
        message:
          "No speech was heard before the listening timeout. Tap the microphone to try again or type below.",
        canRetry: true,
      };
    case "network":
      return {
        kind: "network",
        message:
          "Browser speech recognition hit a network error reaching its speech service. Check your connection and try again, or type below.",
        canRetry: true,
      };
    case "language-not-supported":
      return {
        kind: "language_unsupported",
        message:
          "This browser does not support the selected speech language. Switch to English (India) or type your message below.",
        canRetry: true,
      };
    default:
      return {
        kind: "unknown",
        message:
          "Voice recognition stopped unexpectedly. You can edit any captured text, try again, or type below.",
        canRetry: true,
      };
  }
}

const APPROVAL_PHRASE_PATTERN =
  /\b(confirm|approve|place\s+(?:the\s+|my\s+)?order|submit\s+order|proceed\s+to\s+checkout|checkout|cancel\s+(?:the\s+|my\s+)?order|order\s+kar(?:\s+do)?|haan\s+confirm|yes\s+place)\b/i;

/**
 * Flags recognized phrases that look like checkout approval or cancellation so
 * the UI reminds the user that voice never auto-submits or bypasses explicit
 * approval buttons.
 */
export function isApprovalLikeTranscript(text: string): boolean {
  return APPROVAL_PHRASE_PATTERN.test(text.trim());
}

/**
 * Combines existing composer text with a newly finalized voice transcript,
 * respecting the server's 600-character message limit without silently
 * dropping existing typed context.
 */
export function mergeTranscriptIntoDraft(
  existingDraft: string,
  transcript: string,
): string {
  const cleanTranscript = transcript.trim().replace(/\s+/g, " ");
  if (!cleanTranscript) return existingDraft;
  const trimmedExisting = existingDraft.trimEnd();
  const combined = trimmedExisting
    ? `${trimmedExisting} ${cleanTranscript}`
    : cleanTranscript;
  return combined.slice(0, MAX_CHAT_MESSAGE_LENGTH);
}

const UUID_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const SECRET_LINE_PATTERN =
  /\b(bearer\s+\S+|sk-[a-z0-9_-]+|eyJ[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+)\b/gi;
const INTERNAL_TOOL_PATTERN =
  /\b(search_restaurants|get_menu|add_to_cart|view_cart|preview_order|place_order|track_order|cancel_order)\b/g;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Produces safe, plain spoken text strictly from a completed assistant reply.
 * Excludes raw MCP tool traces, credentials, UUIDs, internal identifiers, and
 * private delivery addresses.
 */
export function sanitizeSpokenReply(
  turn: Pick<ChatTurn, "role" | "content" | "streaming">,
  options?: { deliveryAddress?: string },
): string {
  if (turn.role !== "assistant" || turn.streaming) return "";
  let text = turn.content.trim();
  if (!text) return "";

  if (options?.deliveryAddress) {
    const addr = options.deliveryAddress.trim();
    if (addr.length >= 4) {
      text = text.replace(
        new RegExp(escapeRegExp(addr), "gi"),
        "your saved delivery address",
      );
    }
  }

  text = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(SECRET_LINE_PATTERN, "")
    .replace(UUID_PATTERN, "")
    .replace(INTERNAL_TOOL_PATTERN, "")
    .replace(/₹\s*(\d+(?:,\d{2,3})*(?:\.\d{1,2})?)/g, "$1 rupees")
    .replace(/\s*[·•|]+\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();

  if (text.length > 520) {
    const cut = text.slice(0, 520);
    const lastStop = Math.max(
      cut.lastIndexOf(". "),
      cut.lastIndexOf("? "),
      cut.lastIndexOf("! "),
    );
    text = lastStop > 180 ? cut.slice(0, lastStop + 1) : `${cut.trimEnd()}…`;
  }

  return text;
}

export function selectBestVoice(
  voices: readonly SpeechSynthesisVoice[],
  locale: SpeechLocale,
  preferredVoiceURI?: string,
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  if (preferredVoiceURI) {
    const chosen = voices.find((v) => v.voiceURI === preferredVoiceURI);
    if (chosen) return chosen;
  }
  const exact = voices.find(
    (v) => v.lang.toLowerCase() === locale.toLowerCase(),
  );
  if (exact) return exact;

  const langPrefix = locale.split("-")[0].toLowerCase();
  const sameLang = voices.find((v) =>
    v.lang.toLowerCase().startsWith(`${langPrefix}-`),
  );
  if (sameLang) return sameLang;

  const broadLang = voices.find((v) =>
    v.lang.toLowerCase().startsWith(langPrefix),
  );
  if (broadLang) return broadLang;

  return voices.find((v) => v.default) ?? voices[0] ?? null;
}

/**
 * Returns Indian English, Hindi, and general English voices first so the
 * optional voice picker stays focused and easy to scan.
 */
export function filterRelevantVoices(
  voices: readonly SpeechSynthesisVoice[],
): SpeechSynthesisVoice[] {
  const priority = (v: SpeechSynthesisVoice) => {
    const lang = v.lang.toLowerCase();
    if (lang === "en-in") return 0;
    if (lang === "hi-in") return 1;
    if (lang.startsWith("hi")) return 2;
    if (lang.startsWith("en")) return 3;
    return 4;
  };
  return [...voices]
    .filter((v) => priority(v) <= 3)
    .sort((a, b) => priority(a) - priority(b) || a.name.localeCompare(b.name));
}
