"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  filterRelevantVoices,
  getSpeechRecognitionConstructor,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  mapRecognitionError,
  sanitizeSpokenReply,
  selectBestVoice,
  VOICE_INACTIVITY_TIMEOUT_MS,
  type BrowserSpeechRecognition,
  type MappedRecognitionError,
  type SpeechLocale,
} from "./speech";
import type { ChatTurn } from "./types";

export type VoiceInputStatus =
  "idle" | "listening" | "review" | "error" | "unsupported";

export interface VoiceSessionController {
  recognitionSupported: boolean;
  synthesisSupported: boolean;
  status: VoiceInputStatus;
  locale: SpeechLocale;
  interimTranscript: string;
  lastCapturedTranscript: string;
  error: MappedRecognitionError | null;
  autoSpeak: boolean;
  muted: boolean;
  speakingTurnId: string | null;
  speechOutputNotice: string | null;
  availableVoices: SpeechSynthesisVoice[];
  selectedVoiceURI: string;
  setLocale: (next: SpeechLocale) => void;
  startListening: () => void;
  stopListening: () => void;
  cancelListening: () => void;
  clearInputState: () => void;
  speakTurn: (turn: ChatTurn) => void;
  stopSpeaking: () => void;
  toggleMute: () => void;
  toggleAutoSpeak: () => void;
  setSelectedVoiceURI: (uri: string) => void;
  clearSpeechOutputNotice: () => void;
}

const noopSubscribe = () => () => {};
const EMPTY_VOICES: SpeechSynthesisVoice[] = [];

let cachedVoicesSignature = "";
let cachedVoicesSnapshot: SpeechSynthesisVoice[] = EMPTY_VOICES;

function getVoicesSnapshot(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !isSpeechSynthesisSupported(window)) {
    return EMPTY_VOICES;
  }
  const raw =
    typeof window.speechSynthesis.getVoices === "function"
      ? window.speechSynthesis.getVoices()
      : EMPTY_VOICES;
  const sig = raw.map((v) => `${v.voiceURI}|${v.lang}|${v.name}`).join(";");
  if (sig === cachedVoicesSignature) {
    return cachedVoicesSnapshot;
  }
  cachedVoicesSignature = sig;
  cachedVoicesSnapshot = raw.length ? [...raw] : EMPTY_VOICES;
  return cachedVoicesSnapshot;
}

function subscribeVoices(callback: () => void): () => void {
  if (typeof window === "undefined" || !isSpeechSynthesisSupported(window)) {
    return () => {};
  }
  const synth = window.speechSynthesis;
  if (typeof synth.addEventListener === "function") {
    synth.addEventListener("voiceschanged", callback);
    return () => synth.removeEventListener("voiceschanged", callback);
  }
  return () => {};
}

export function useVoiceSession(options: {
  enabled: boolean;
  deliveryAddress?: string;
  onFinalTranscript: (transcript: string) => void;
  onTrigger?: () => void;
}): VoiceSessionController {
  const { enabled, deliveryAddress, onFinalTranscript, onTrigger } = options;

  const recognitionSupported = useSyncExternalStore(
    noopSubscribe,
    () => isSpeechRecognitionSupported(),
    () => false,
  );
  const synthesisSupported = useSyncExternalStore(
    noopSubscribe,
    () => isSpeechSynthesisSupported(),
    () => false,
  );
  const rawVoices = useSyncExternalStore(
    subscribeVoices,
    getVoicesSnapshot,
    () => EMPTY_VOICES,
  );
  const availableVoices = useMemo(
    () => filterRelevantVoices(rawVoices),
    [rawVoices],
  );

  const [status, setStatus] = useState<VoiceInputStatus>("idle");
  const [locale, setLocaleState] = useState<SpeechLocale>("en-IN");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [lastCapturedTranscript, setLastCapturedTranscript] = useState("");
  const [error, setError] = useState<MappedRecognitionError | null>(null);

  // Spoken output is strictly opt-in — never speaks by default without user action.
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState("");
  const [speechOutputNotice, setSpeechOutputNotice] = useState<string | null>(
    null,
  );

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const sessionIdRef = useRef(0);
  const speakTokenRef = useRef(0);
  const cancelledRef = useRef(false);
  const hadErrorRef = useRef(false);
  const finalBufferRef = useRef("");
  const interimBufferRef = useRef("");
  const mountedRef = useRef(true);
  const onFinalTranscriptRef = useRef(onFinalTranscript);

  useEffect(() => {
    onFinalTranscriptRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  const clearTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    speakTokenRef.current += 1;
    if (typeof window !== "undefined" && isSpeechSynthesisSupported(window)) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser cancel errors on teardown.
      }
    }
    if (mountedRef.current) {
      setSpeakingTurnId(null);
    }
  }, []);

  const abortActiveRecognition = useCallback(() => {
    clearTimer();
    const active = recognitionRef.current;
    recognitionRef.current = null;
    if (active) {
      active.onstart = null;
      active.onresult = null;
      active.onerror = null;
      active.onend = null;
      try {
        active.abort();
      } catch {
        // Ignore abort errors when recognition already stopped.
      }
    }
  }, [clearTimer]);

  const cancelListening = useCallback(() => {
    cancelledRef.current = true;
    sessionIdRef.current += 1;
    abortActiveRecognition();
    finalBufferRef.current = "";
    interimBufferRef.current = "";
    if (mountedRef.current) {
      setInterimTranscript("");
      setError(null);
      setStatus("idle");
    }
  }, [abortActiveRecognition]);

  const stopListening = useCallback(() => {
    clearTimer();
    const active = recognitionRef.current;
    if (!active) {
      setStatus((prev) => (prev === "listening" ? "idle" : prev));
      return;
    }
    try {
      active.stop();
    } catch {
      abortActiveRecognition();
      setStatus("idle");
    }
  }, [abortActiveRecognition, clearTimer]);

  const startListening = useCallback(() => {
    if (!enabled) return;
    onTrigger?.();

    // Prevent audio loopback: always cancel spoken replies before listening.
    stopSpeaking();

    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      setError({
        kind: "unsupported",
        message:
          "Voice input isn’t supported in this browser. Use Chrome, Edge, or Safari over HTTPS for microphone ordering, or type below.",
        canRetry: false,
      });
      setStatus("unsupported");
      return;
    }

    // Cleanly invalidate any in-flight recognition session on repeated activation.
    abortActiveRecognition();
    const mySession = sessionIdRef.current + 1;
    sessionIdRef.current = mySession;
    cancelledRef.current = false;
    hadErrorRef.current = false;
    finalBufferRef.current = "";
    interimBufferRef.current = "";

    setError(null);
    setInterimTranscript("");
    setLastCapturedTranscript("");
    setSpeechOutputNotice(null);

    let recognition: BrowserSpeechRecognition;
    try {
      recognition = new Ctor();
    } catch {
      setError({
        kind: "unknown",
        message:
          "Could not start browser speech recognition. Please try again or type below.",
        canRetry: true,
      });
      setStatus("error");
      return;
    }

    // Single-utterance explicit activation only — never background continuous listening.
    recognition.lang = locale;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    const resetSafetyTimer = () => {
      clearTimer();
      timeoutRef.current = window.setTimeout(() => {
        if (sessionIdRef.current !== mySession || !mountedRef.current) return;
        hadErrorRef.current = true;
        abortActiveRecognition();
        setInterimTranscript("");
        setError({
          kind: "timeout",
          message:
            "Listening timed out before speech was detected. Tap the microphone to try again or type below.",
          canRetry: true,
        });
        setStatus("error");
      }, VOICE_INACTIVITY_TIMEOUT_MS);
    };

    recognition.onstart = () => {
      if (sessionIdRef.current !== mySession || !mountedRef.current) return;
      setStatus("listening");
      resetSafetyTimer();
    };

    recognition.onresult = (event) => {
      if (
        sessionIdRef.current !== mySession ||
        cancelledRef.current ||
        !mountedRef.current
      ) {
        return;
      }
      resetSafetyTimer();

      let nextFinal = "";
      let nextInterim = "";
      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i];
        const alt = res?.[0];
        if (!res || !alt?.transcript) continue;
        if (res.isFinal) {
          nextFinal = `${nextFinal} ${alt.transcript}`.trim();
        } else {
          nextInterim = `${nextInterim} ${alt.transcript}`.trim();
        }
      }

      finalBufferRef.current = nextFinal;
      interimBufferRef.current = nextInterim;
      setInterimTranscript(
        [nextFinal, nextInterim].filter(Boolean).join(" ").trim(),
      );
    };

    recognition.onerror = (event) => {
      if (sessionIdRef.current !== mySession || !mountedRef.current) return;
      clearTimer();
      if (cancelledRef.current || event.error === "aborted") {
        return;
      }
      hadErrorRef.current = true;
      const mapped = mapRecognitionError(event.error);
      if (mapped) {
        setError(mapped);
        setStatus("error");
      }
    };

    recognition.onend = () => {
      if (sessionIdRef.current !== mySession || !mountedRef.current) return;
      clearTimer();
      recognitionRef.current = null;

      if (cancelledRef.current) {
        setInterimTranscript("");
        setStatus("idle");
        return;
      }

      if (hadErrorRef.current) {
        setInterimTranscript("");
        return;
      }

      const captured = (
        finalBufferRef.current || interimBufferRef.current
      ).trim();
      setInterimTranscript("");

      if (!captured) {
        setError({
          kind: "empty",
          message:
            "No words were captured. Speak clearly after tapping the mic, or type your message below.",
          canRetry: true,
        });
        setStatus("error");
        return;
      }

      // Transcript goes to the editable textarea ONLY — never auto-submitted.
      setLastCapturedTranscript(captured);
      setStatus("review");
      onFinalTranscriptRef.current(captured);
    };

    recognitionRef.current = recognition;
    setStatus("listening");
    resetSafetyTimer();

    try {
      recognition.start();
    } catch {
      hadErrorRef.current = true;
      abortActiveRecognition();
      setError({
        kind: "unknown",
        message:
          "Browser microphone couldn’t start right now. Try again or type your message below.",
        canRetry: true,
      });
      setStatus("error");
    }
  }, [
    abortActiveRecognition,
    clearTimer,
    enabled,
    locale,
    onTrigger,
    stopSpeaking,
  ]);

  const setLocale = useCallback(
    (next: SpeechLocale) => {
      setLocaleState(next);
      setError(null);
      if (recognitionRef.current) {
        cancelListening();
      }
    },
    [cancelListening],
  );

  const clearInputState = useCallback(() => {
    setError(null);
    setInterimTranscript("");
    setLastCapturedTranscript("");
    setStatus((prev) => (prev === "listening" ? prev : "idle"));
  }, []);

  const speakTurn = useCallback(
    (turn: ChatTurn) => {
      setSpeechOutputNotice(null);
      if (
        typeof window === "undefined" ||
        !isSpeechSynthesisSupported(window)
      ) {
        setSpeechOutputNotice(
          "Spoken replies aren’t supported in this browser.",
        );
        return;
      }
      if (muted) {
        setSpeechOutputNotice(
          "Spoken replies are muted. Unmute to listen to responses.",
        );
        return;
      }
      const spokenText = sanitizeSpokenReply(turn, { deliveryAddress });
      if (!spokenText) return;

      // Safety: always stop microphone recognition before speaking assistant replies.
      if (recognitionRef.current) {
        cancelListening();
      }

      try {
        const mySpeakToken = speakTokenRef.current + 1;
        speakTokenRef.current = mySpeakToken;
        window.speechSynthesis.cancel();
        const utterance = new window.SpeechSynthesisUtterance(spokenText);
        utterance.lang = locale;
        const voice = selectBestVoice(
          availableVoices,
          locale,
          selectedVoiceURI,
        );
        if (voice) utterance.voice = voice;

        utterance.onend = () => {
          if (mountedRef.current && speakTokenRef.current === mySpeakToken) {
            setSpeakingTurnId((current) =>
              current === turn.id ? null : current,
            );
          }
        };
        utterance.onerror = (ev) => {
          if (!mountedRef.current || speakTokenRef.current !== mySpeakToken) {
            return;
          }
          setSpeakingTurnId((current) =>
            current === turn.id ? null : current,
          );
          if (ev.error !== "canceled" && ev.error !== "interrupted") {
            setSpeechOutputNotice(
              "Could not play speech output on this browser.",
            );
          }
        };

        setSpeakingTurnId(turn.id);
        window.speechSynthesis.speak(utterance);
      } catch {
        setSpeakingTurnId(null);
        setSpeechOutputNotice("Could not play speech output on this browser.");
      }
    },
    [
      availableVoices,
      cancelListening,
      deliveryAddress,
      locale,
      muted,
      selectedVoiceURI,
    ],
  );

  const toggleMute = useCallback(() => {
    setSpeechOutputNotice(null);
    setMuted((prev) => {
      const next = !prev;
      if (next) stopSpeaking();
      return next;
    });
  }, [stopSpeaking]);

  const toggleAutoSpeak = useCallback(() => {
    setSpeechOutputNotice(null);
    if (!synthesisSupported) {
      setSpeechOutputNotice("Spoken replies aren’t supported in this browser.");
      return;
    }
    setAutoSpeak((prev) => {
      const next = !prev;
      if (!next) stopSpeaking();
      return next;
    });
  }, [stopSpeaking, synthesisSupported]);

  const clearSpeechOutputNotice = useCallback(() => {
    setSpeechOutputNotice(null);
  }, []);

  // Mandatory cleanup on unmount: abort active mic, clear timers, cancel TTS.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sessionIdRef.current += 1;
      speakTokenRef.current += 1;
      abortActiveRecognition();
      if (typeof window !== "undefined" && isSpeechSynthesisSupported(window)) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore teardown errors.
        }
      }
    };
  }, [abortActiveRecognition]);

  return {
    recognitionSupported,
    synthesisSupported,
    status,
    locale,
    interimTranscript,
    lastCapturedTranscript,
    error,
    autoSpeak,
    muted,
    speakingTurnId,
    speechOutputNotice,
    availableVoices,
    selectedVoiceURI,
    setLocale,
    startListening,
    stopListening,
    cancelListening,
    clearInputState,
    speakTurn,
    stopSpeaking,
    toggleMute,
    toggleAutoSpeak,
    setSelectedVoiceURI,
    clearSpeechOutputNotice,
  };
}
