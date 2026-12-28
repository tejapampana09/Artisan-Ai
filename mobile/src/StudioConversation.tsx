import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AudioModule } from "expo-audio";
import * as ImageManipulator from "expo-image-manipulator";
import { WebView } from "react-native-webview";
import { api } from "./api";
import { theme } from "./theme";
import {
  LIVE_LANGUAGES,
  LIVE_WEBRTC_HTML,
  LiveCosts,
  LiveCraft,
  LiveTranscriptTurn,
  chunkBase64,
  createLiveEventParser,
  explainLiveFailure,
  serializeBridgeMessage,
} from "./services/catalogLiveProtocol";

export type StudioDraft = {
  title: string;
  materials: string;
  story: string;
  stock: string | number | null;
  material: string | number | null;
  labour: string | number | null;
  packaging: string | number | null;
  other: string | number | null;
  price: string | number | null;
};

type Props = {
  language: string;
  setLanguage: (lang: string) => void;
  initial: StudioDraft;
  photo: string | null;
  photoPreview: string | null;
  photoCount: number;
  photoBusy?: boolean;
  onPickPhoto: () => Promise<void> | void;
  onSnapPhoto: () => Promise<void> | void;
  apply: (draft: StudioDraft, nextSubStep?: "PHOTO" | "QNA" | "COSTS") => void;
  onGenerateDraft: (draft: StudioDraft) => void;
  close: () => void;
};

const COST_GRID_FIELDS: Array<[keyof LiveCosts, string, string]> = [
  ["material", "Material", "వస్తువు"],
  ["labour", "Labour", "కూలీ"],
  ["packaging", "Packaging", "ప్యాకింగ్"],
  ["other", "Other", "ఇతర"],
];

const SHORT_LANG_LABELS: Record<string, string> = {
  te: "తెలుగు",
  en: "English",
  hi: "हिन्दी",
  ta: "தமிழ்",
  bn: "বাংলা",
};

const LOCALE_MAP: Record<string, string> = {
  te: "te-IN",
  hi: "hi-IN",
  en: "en-IN",
  ta: "ta-IN",
  bn: "bn-IN",
};

function draftToCraft(d: StudioDraft): LiveCraft {
  return {
    name: String(d.title || ""),
    materials: String(d.materials || ""),
    notes: String(d.story || ""),
  };
}

function draftToCosts(d: StudioDraft): LiveCosts {
  return {
    material: d.material == null ? "" : String(d.material),
    labour: d.labour == null ? "" : String(d.labour),
    packaging: d.packaging == null ? "" : String(d.packaging),
    other: d.other == null ? "" : String(d.other),
    selling_price: d.price == null ? "" : String(d.price),
  };
}

function toStudioDraft(craft: LiveCraft, costs: LiveCosts, stock: string | number | null): StudioDraft {
  return {
    title: craft.name,
    materials: craft.materials,
    story: craft.notes,
    stock,
    material: costs.material === "" ? null : costs.material,
    labour: costs.labour === "" ? null : costs.labour,
    packaging: costs.packaging === "" ? null : costs.packaging,
    other: costs.other === "" ? null : costs.other,
    price: costs.selling_price === "" ? null : costs.selling_price,
  };
}

async function prepareCraftFrame(uri: string | null): Promise<string> {
  if (!uri || (!uri.startsWith("file://") && !uri.startsWith("content://") && !uri.startsWith("data:image/jpeg;base64,"))) {
    return "";
  }
  try {
    for (const quality of [0.45, 0.25]) {
      const out = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: 420 } }],
        { compress: quality, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );
      if (out.base64 && out.base64.length < 56000) return out.base64;
    }
  } catch {
    // An unreadable photo should never block Gemini Live voice.
  }
  return "";
}

function getSpeechModule(): any {
  try {
    return require("expo-speech-recognition")?.ExpoSpeechRecognitionModule || null;
  } catch {
    return null;
  }
}

export default function StudioConversation({
  language,
  setLanguage,
  initial,
  photo,
  photoPreview,
  photoCount,
  photoBusy = false,
  onPickPhoto,
  onSnapPhoto,
  apply,
  onGenerateDraft,
  close,
}: Props) {
  const te = language === "te";
  const tr = (en: string, t: string) => (te ? t : en);
  const WebViewComponent = WebView as any;
  const hasPhoto = photoCount > 0 || Boolean(photoPreview);

  const [activeStep, setActiveStep] = useState<"PHOTO" | "LIVE">(hasPhoto ? "LIVE" : "PHOTO");
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [bridgeKey, setBridgeKey] = useState(0);
  const [craft, setCraft] = useState<LiveCraft>(() => draftToCraft(initial));
  const [costs, setCosts] = useState<LiveCosts>(() => draftToCosts(initial));
  const [phase, setPhase] = useState<"idle" | "connecting" | "live">("idle");
  const [refining, setRefining] = useState(false);
  const [autoFilling, setAutoFilling] = useState(false);
  const [justUpdated, setJustUpdated] = useState(false);
  const [muted, setMuted] = useState(false);
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const [caption, setCaption] = useState<{ source: string; text: string } | null>(null);
  const [error, setError] = useState("");
  const [permissionBlocked, setPermissionBlocked] = useState(false);
  const [hasTranscript, setHasTranscript] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [pendingAutoGenerate, setPendingAutoGenerate] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);

  const pulseAnim = useRef(new Animated.Value(0)).current;
  const pulseLoopRef = useRef<Animated.CompositeAnimation | null>(null);
  const webViewRef = useRef<any>(null);
  const bridgeReadyRef = useRef(false);
  const pendingStartPayloadRef = useRef<{ craft: LiveCraft; picture: string } | null>(null);
  const bridgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const phaseRef = useRef<"idle" | "connecting" | "live">("idle");
  const craftRef = useRef<LiveCraft>(craft);
  const costsRef = useRef<LiveCosts>(costs);
  const stockRef = useRef<string | number | null>(initial.stock ?? null);
  const langRef = useRef(language);
  const sessionIdRef = useRef(0);
  const endedSessionRef = useRef(-1);
  const offerAbortRef = useRef<AbortController | null>(null);
  const parserRef = useRef<ReturnType<typeof createLiveEventParser> | null>(null);
  const lastTranscriptRef = useRef<LiveTranscriptTurn[]>([]);
  const liveRefineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveRefineInFlightRef = useRef(false);
  const liveRefinePendingRef = useRef(false);
  const updatedFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hadPhotoRef = useRef(hasPhoto);
  const dictationCleanupRef = useRef<(() => void) | null>(null);
  const dictatingRef = useRef(false);

  langRef.current = language;
  const active = phase === "live";
  const busy = phase !== "idle" || refining;
  const totalCost =
    (Number(costs.material) || 0) +
    (Number(costs.labour) || 0) +
    (Number(costs.packaging) || 0) +
    (Number(costs.other) || 0);

  // Auto-advance from Step 1 to Step 2 when the artisan adds their first photo.
  useEffect(() => {
    if (!hadPhotoRef.current && hasPhoto && activeStep === "PHOTO") {
      setActiveStep("LIVE");
    }
    hadPhotoRef.current = hasPhoto;
  }, [hasPhoto, activeStep]);

  // Smooth concentric pulse while live & unmuted.
  useEffect(() => {
    if (active && !muted) {
      pulseAnim.setValue(0);
      const loop = Animated.loop(
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1600,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        })
      );
      pulseLoopRef.current = loop;
      loop.start();
    } else {
      pulseLoopRef.current?.stop();
      pulseLoopRef.current = null;
      pulseAnim.setValue(0);
    }
    return () => {
      pulseLoopRef.current?.stop();
    };
  }, [active, muted, pulseAnim]);

  function clearBridgeTimer() {
    if (bridgeTimerRef.current) {
      clearTimeout(bridgeTimerRef.current);
      bridgeTimerRef.current = null;
    }
  }

  function postToBridge(message: Record<string, unknown>) {
    if (!webViewRef.current || !bridgeReadyRef.current) return false;
    webViewRef.current.injectJavaScript(serializeBridgeMessage(message));
    return true;
  }

  function dispatchStartToBridge(payload: { craft: LiveCraft; picture: string }) {
    clearBridgeTimer();
    if (!bridgeReadyRef.current || !webViewRef.current) {
      pendingStartPayloadRef.current = payload;
      const mySession = sessionIdRef.current;
      bridgeTimerRef.current = setTimeout(() => {
        if (mountedRef.current && sessionIdRef.current === mySession && !bridgeReadyRef.current) {
          pendingStartPayloadRef.current = null;
          finalizeSession(explainLiveFailure({ code: "bridge_timeout" }), false, mySession);
        }
      }, 6000);
      return;
    }
    pendingStartPayloadRef.current = null;
    // Chunk base64 images so Android injectJavaScript never chokes on a large single payload.
    postToBridge({ type: "INIT", craft: payload.craft });
    for (const chunk of chunkBase64(payload.picture, 10000)) {
      postToBridge({ type: "PIC_CHUNK", chunk });
    }
    postToBridge({ type: "START" });
  }

  function flashUpdated() {
    if (!mountedRef.current) return;
    setJustUpdated(true);
    if (updatedFlashTimerRef.current) clearTimeout(updatedFlashTimerRef.current);
    updatedFlashTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setJustUpdated(false);
    }, 2200);
  }

  function clearLiveRefine() {
    if (liveRefineTimerRef.current) {
      clearTimeout(liveRefineTimerRef.current);
      liveRefineTimerRef.current = null;
    }
    liveRefinePendingRef.current = false;
    if (mountedRef.current) setAutoFilling(false);
  }

  function updateCraftState(patchOrFn: Partial<LiveCraft> | ((prev: LiveCraft) => LiveCraft)) {
    const prev = craftRef.current;
    const next = typeof patchOrFn === "function" ? patchOrFn(prev) : { ...prev, ...patchOrFn };
    craftRef.current = next;
    if (mountedRef.current) setCraft(next);
  }

  function updateCostsState(patchOrFn: Partial<LiveCosts> | ((prev: LiveCosts) => LiveCosts)) {
    const prev = costsRef.current;
    const next = typeof patchOrFn === "function" ? patchOrFn(prev) : { ...prev, ...patchOrFn };
    costsRef.current = next;
    if (mountedRef.current) setCosts(next);
  }

  function stopDictation() {
    const cleanup = dictationCleanupRef.current;
    dictationCleanupRef.current = null;
    dictatingRef.current = false;
    cleanup?.();
    if (mountedRef.current) setDictating(false);
  }

  async function toggleDictation() {
    if (busy) return;
    if (dictatingRef.current) {
      try {
        getSpeechModule()?.stop?.();
      } catch {
        stopDictation();
      }
      return;
    }
    const SpeechModule = getSpeechModule();
    if (!SpeechModule) {
      setError(tr("Quick voice typing is unavailable on this build. Use Gemini Live or type below.", "ఈ బిల్డ్‌లో క్విక్ వాయిస్ టైపింగ్ లేదు. Gemini Live వాడండి లేదా టైప్ చేయండి."));
      return;
    }
    setError("");
    setPermissionBlocked(false);
    try {
      const perm = await SpeechModule.requestPermissionsAsync();
      if (!mountedRef.current) return;
      if (!perm?.granted) {
        setError(explainLiveFailure({ name: "NotAllowedError" }));
        setPermissionBlocked(perm?.canAskAgain === false);
        return;
      }

      let finalWords = "";
      const resultSub = SpeechModule.addListener("result", (e: any) => {
        const text = String(e?.results?.[0]?.transcript || "").trim();
        if (text && e?.isFinal) finalWords = text;
        if (text && mountedRef.current) setCaption({ source: "user", text });
      });
      const errSub = SpeechModule.addListener("error", () => {
        stopDictation();
        if (mountedRef.current) setCaption(null);
      });
      const endSub = SpeechModule.addListener("end", () => {
        stopDictation();
        if (!mountedRef.current) return;
        setCaption(null);
        if (finalWords) {
          const nextNotes = [craftRef.current.notes.trim(), finalWords].filter(Boolean).join("\n");
          updateCraftState({ notes: nextNotes });
          const nextTurn: LiveTranscriptTurn = { role: "user", text: finalWords };
          const nextConvo = [...lastTranscriptRef.current, nextTurn];
          lastTranscriptRef.current = nextConvo;
          setHasTranscript(true);
          void refineDetails({ transcript: nextConvo, notes: nextNotes });
        }
      });

      dictationCleanupRef.current = () => {
        try {
          resultSub.remove();
          errSub.remove();
          endSub.remove();
          SpeechModule.abort?.();
        } catch {}
      };
      dictatingRef.current = true;
      setDictating(true);
      await SpeechModule.start({
        lang: LOCALE_MAP[langRef.current] || "te-IN",
        interimResults: true,
        maxAlternatives: 1,
        continuous: false,
        addsPunctuation: true,
      });
    } catch {
      stopDictation();
      if (mountedRef.current) {
        setError(tr("Could not start dictation. Try Gemini Live or type below.", "డిక్టేషన్ ప్రారంభం కాలేదు. Gemini Live వాడండి లేదా టైప్ చేయండి."));
      }
    }
  }

  function applyRefined(
    result: {
      product_name?: string | null;
      materials?: string[] | null;
      craft_details?: string | null;
      costs?: Record<string, number> | null;
    },
    {
      snapshotCraft = null,
      snapshotCosts = null,
      nonDestructive = false,
    }: {
      snapshotCraft?: LiveCraft | null;
      snapshotCosts?: LiveCosts | null;
      nonDestructive?: boolean;
    } = {}
  ) {
    if (!result || typeof result !== "object") return;
    const curCraft = craftRef.current;
    const craftPatch: Partial<LiveCraft> = {};
    if (result.product_name && (!nonDestructive || !curCraft.name || curCraft.name === snapshotCraft?.name)) {
      craftPatch.name = result.product_name;
    }
    if (Array.isArray(result.materials) && result.materials.length > 0) {
      const nextMaterials = result.materials.join(", ").slice(0, 500);
      if (!nonDestructive || !curCraft.materials || curCraft.materials === snapshotCraft?.materials) {
        craftPatch.materials = nextMaterials;
      }
    }
    if (result.craft_details && (!nonDestructive || !curCraft.notes.trim())) {
      craftPatch.notes = result.craft_details;
    }

    let changed = false;
    if (Object.keys(craftPatch).length > 0) {
      changed = true;
      updateCraftState(craftPatch);
    }

    if (result.costs && typeof result.costs === "object") {
      const curCosts = costsRef.current;
      const costPatch: Partial<LiveCosts> = {};
      for (const [k, v] of Object.entries(result.costs)) {
        if (k in curCosts && typeof v === "number" && Number.isFinite(v) && v >= 0) {
          const key = k as keyof LiveCosts;
          const curVal = curCosts[key];
          const isEmpty = curVal === "";
          const unchanged = snapshotCosts ? String(curVal) === String(snapshotCosts[key]) : false;
          if (!nonDestructive || isEmpty || unchanged) {
            costPatch[key] = String(v);
          }
        }
      }
      if (Object.keys(costPatch).length > 0) {
        changed = true;
        updateCostsState(costPatch);
      }
    }
    if (changed) flashUpdated();
  }

  async function runLiveRefine() {
    if (!mountedRef.current || phaseRef.current !== "live") return;
    if (liveRefineInFlightRef.current) {
      liveRefinePendingRef.current = true;
      return;
    }
    const mySession = sessionIdRef.current;
    const transcript = lastTranscriptRef.current.slice();
    const snapCraft = { ...craftRef.current };
    const snapCosts = { ...costsRef.current };
    if (!transcript.length && !snapCraft.notes.trim()) return;

    liveRefineInFlightRef.current = true;
    setAutoFilling(true);
    try {
      const refined = await api.extractLiveDraft({
        language: langRef.current,
        transcript,
        notes: snapCraft.notes,
        existing_craft: snapCraft,
        existing_costs: snapCosts,
      });
      if (!mountedRef.current || phaseRef.current !== "live" || sessionIdRef.current !== mySession) return;
      applyRefined(refined, { snapshotCraft: snapCraft, snapshotCosts: snapCosts, nonDestructive: true });
    } catch {
      // Non-fatal: End/manual refine stays available.
    } finally {
      liveRefineInFlightRef.current = false;
      if (mountedRef.current && sessionIdRef.current === mySession) setAutoFilling(false);
      if (
        liveRefinePendingRef.current &&
        mountedRef.current &&
        phaseRef.current === "live" &&
        sessionIdRef.current === mySession
      ) {
        liveRefinePendingRef.current = false;
        scheduleLiveRefine();
      }
    }
  }

  function scheduleLiveRefine() {
    if (!mountedRef.current || phaseRef.current !== "live") return;
    if (liveRefineTimerRef.current) clearTimeout(liveRefineTimerRef.current);
    liveRefineTimerRef.current = setTimeout(() => {
      liveRefineTimerRef.current = null;
      void runLiveRefine();
    }, 500);
  }

  async function refineDetails({
    transcript = [],
    notes = "",
    afterAutoGenerate = false,
  }: {
    transcript?: LiveTranscriptTurn[];
    notes?: string;
    afterAutoGenerate?: boolean;
  } = {}) {
    if (!transcript.length && !notes.trim()) {
      if (afterAutoGenerate && mountedRef.current) setPendingAutoGenerate(true);
      return;
    }
    setRefining(true);
    setError("");
    setPermissionBlocked(false);
    try {
      const refined = await api.extractLiveDraft({
        language: langRef.current,
        transcript,
        notes,
        existing_craft: craftRef.current,
        existing_costs: costsRef.current,
      });
      if (!mountedRef.current) return;
      applyRefined(refined);
    } catch {
      if (mountedRef.current) {
        setError(tr("Could not auto-refine right now. Your notes are safe to edit.", "ఇప్పుడు ఆటో-రిఫైన్ కాలేదు. మీ వివరాలను క్రింద ఎడిట్ చేయవచ్చు."));
      }
    } finally {
      if (mountedRef.current) {
        setRefining(false);
        if (afterAutoGenerate) setPendingAutoGenerate(true);
      }
    }
  }

  function finalizeSession(
    reasonMessage: string,
    autoGenerate = false,
    sessionToFinish = sessionIdRef.current,
    blocked = false
  ) {
    if (endedSessionRef.current === sessionToFinish) return;
    endedSessionRef.current = sessionToFinish;
    clearBridgeTimer();
    pendingStartPayloadRef.current = null;
    offerAbortRef.current?.abort();
    offerAbortRef.current = null;
    phaseRef.current = "idle";
    sessionIdRef.current += 1;
    clearLiveRefine();

    const parser = parserRef.current;
    parserRef.current = null;
    parser?.flush();
    const transcript = parser?.getConversation() || lastTranscriptRef.current.slice();
    if (transcript.length > 0) {
      lastTranscriptRef.current = transcript;
      if (mountedRef.current) setHasTranscript(true);
    }

    if (!mountedRef.current) return;
    setPhase("idle");
    setMuted(false);
    setPlaybackBlocked(false);
    setCaption(null);
    setError(reasonMessage);
    setPermissionBlocked(blocked);

    const notes = craftRef.current.notes || "";
    if (transcript.length > 0 || notes.trim().length > 0) {
      void refineDetails({ transcript, notes, afterAutoGenerate: autoGenerate });
    } else if (autoGenerate) {
      setPendingAutoGenerate(true);
    }
  }

  function stopLive(cause = "user_stop", autoGenerate = false) {
    pendingStartPayloadRef.current = null;
    clearBridgeTimer();
    const currentSession = sessionIdRef.current;
    postToBridge({ type: "STOP", cause });
    finalizeSession("", autoGenerate, currentSession);
  }

  async function requestMicPermission(): Promise<"granted" | "denied" | "blocked"> {
    if (Platform.OS === "android") {
      const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
        title: tr("Microphone permission", "మైక్రోఫోన్ అనుమతి"),
        message: tr(
          "Artisan AI needs your microphone to listen and fill your craft listing.",
          "మీ వస్తువు వివరాలను విని ఆటో-ఫిల్ చేయడానికి మైక్రోఫోన్ అనుమతి అవసరం."
        ),
        buttonPositive: tr("Allow", "అనుమతించు"),
        buttonNegative: tr("Cancel", "రద్దు"),
      });
      if (result === PermissionsAndroid.RESULTS.GRANTED) return "granted";
      if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return "blocked";
      return "denied";
    }
    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (perm?.granted) return "granted";
    return perm?.canAskAgain === false ? "blocked" : "denied";
  }

  async function startLive() {
    if (phaseRef.current !== "idle" || refining) return;
    const wasDictating = dictatingRef.current;
    if (wasDictating) {
      stopDictation();
      await new Promise((r) => setTimeout(r, 140));
    }

    setError("");
    setPermissionBlocked(false);
    setPendingAutoGenerate(false);
    setJustUpdated(false);
    lastTranscriptRef.current = [];
    setHasTranscript(false);
    clearLiveRefine();

    const mySession = sessionIdRef.current + 1;
    sessionIdRef.current = mySession;
    endedSessionRef.current = -1;
    phaseRef.current = "connecting";
    setPhase("connecting");

    try {
      const permStatus = await requestMicPermission();
      if (!mountedRef.current || sessionIdRef.current !== mySession) return;
      if (permStatus !== "granted") {
        finalizeSession(
          explainLiveFailure(
            permStatus === "blocked" ? { code: "permission_blocked" } : { name: "NotAllowedError" }
          ),
          false,
          mySession,
          permStatus === "blocked"
        );
        return;
      }

      const picture = await prepareCraftFrame(photoPreview || photo);
      if (!mountedRef.current || sessionIdRef.current !== mySession) return;

      parserRef.current = createLiveEventParser({
        onWords: (words) => {
          updateCraftState((prev) => ({
            ...prev,
            notes: [prev.notes.trim(), words].filter(Boolean).join("\n"),
          }));
        },
        onCaption: (source, text) => {
          if (mountedRef.current && sessionIdRef.current === mySession) {
            setCaption(text ? { source, text } : null);
          }
        },
        onFacts: (patch) => {
          updateCraftState(patch);
          flashUpdated();
        },
        onCosts: (patch) => {
          updateCostsState(patch);
          flashUpdated();
        },
        onTurn: (conversation, source) => {
          lastTranscriptRef.current = conversation;
          if (mountedRef.current && conversation.length > 0) setHasTranscript(true);
          if (source === "user" || conversation.length >= 2) scheduleLiveRefine();
        },
        onComplete: () => {
          stopLive("finish_interview", true);
        },
        getState: () => ({ craft: craftRef.current, costs: costsRef.current }),
        send: (message) => {
          postToBridge({ type: "SEND", message });
        },
        fail: () => {
          postToBridge({ type: "STOP", cause: "server_event" });
          finalizeSession(explainLiveFailure(null), false, mySession);
        },
      });

      dispatchStartToBridge({
        craft: craftRef.current,
        picture,
      });
    } catch (err: any) {
      if (sessionIdRef.current === mySession) {
        finalizeSession(explainLiveFailure(err), false, mySession);
      }
    }
  }

  async function handleOffer(sdp: string, gen: number) {
    const mySession = sessionIdRef.current;
    if (!sdp || phaseRef.current === "idle") return;
    offerAbortRef.current?.abort();
    const controller = new AbortController();
    offerAbortRef.current = controller;

    try {
      const session = await api.startLiveSession(langRef.current);
      if (!mountedRef.current || sessionIdRef.current !== mySession || controller.signal.aborted) return;
      if (!session?.auth_token?.startsWith("auth_tokens/") || !session.interaction_id) {
        throw new Error("Invalid session");
      }

      const id = encodeURIComponent(session.interaction_id);
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/interactions/${id}:webrtc`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": session.auth_token,
        },
        body: JSON.stringify({ offer_sdp: sdp }),
      });
      if (!response.ok) {
        throw Object.assign(new Error("Voice negotiation failed"), { status: response.status });
      }
      const data = await response.json();
      if (!data?.answer_sdp) throw new Error("Missing answer");
      if (!mountedRef.current || sessionIdRef.current !== mySession || controller.signal.aborted) return;
      postToBridge({ type: "ANSWER", sdp: data.answer_sdp, gen });
    } catch (err: any) {
      if (controller.signal.aborted || sessionIdRef.current !== mySession) return;
      postToBridge({ type: "STOP", cause: "signaling_error" });
      finalizeSession(explainLiveFailure(err), false, mySession);
    }
  }

  function handleBridgeMessage(event: any) {
    let msg: any;
    try {
      msg = JSON.parse(event?.nativeEvent?.data || "{}");
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "BRIDGE_READY") {
      bridgeReadyRef.current = true;
      clearBridgeTimer();
      if (pendingStartPayloadRef.current && phaseRef.current !== "idle") {
        const queued = pendingStartPayloadRef.current;
        pendingStartPayloadRef.current = null;
        dispatchStartToBridge(queued);
      }
    } else if (msg.type === "OFFER") {
      void handleOffer(String(msg.sdp || ""), Number(msg.gen || 0));
    } else if (msg.type === "READY") {
      if (phaseRef.current !== "idle") {
        phaseRef.current = "live";
        if (mountedRef.current) setPhase("live");
      }
    } else if (msg.type === "FRAME") {
      parserRef.current?.receive(msg.frame);
    } else if (msg.type === "PLAYBACK_BLOCKED") {
      if (mountedRef.current) setPlaybackBlocked(true);
    } else if (msg.type === "ERROR") {
      const blocked = msg.name === "NotAllowedError" || msg.name === "PermissionDeniedError";
      finalizeSession(
        explainLiveFailure({ name: msg.name, message: msg.message }),
        false,
        sessionIdRef.current,
        blocked
      );
    } else if (msg.type === "ENDED") {
      let message = "";
      if (msg.reason === "timeout") {
        message = tr("Voice took too long to connect. Tap Retry or use Speak below.", "కనెక్ట్ అవ్వడానికి ఎక్కువ సమయం పట్టింది. మళ్లీ ప్రయత్నించండి.");
      } else if (msg.reason === "mic_ended") {
        message = tr("Your microphone disconnected. Tap Retry.", "మైక్రోఫోన్ డిస్‌కనెక్ట్ అయింది. మళ్లీ ప్రయత్నించండి.");
      } else if (msg.reason === "unavailable") {
        message = tr("Live voice isn't supported in this WebView. Use Speak or type below.", "ఈ ఫోన్‌లో లైవ్ వాయిస్ అందుబాటులో లేదు. Speak వాడండి లేదా టైప్ చేయండి.");
      } else if (msg.reason === "error") {
        message = explainLiveFailure(null);
      }
      finalizeSession(message, false);
    }
  }

  function handleBridgeReset() {
    bridgeReadyRef.current = false;
    clearBridgeTimer();
    if (phaseRef.current !== "idle") {
      finalizeSession(explainLiveFailure(null), false);
    }
    setBridgeKey((k) => k + 1);
  }

  useEffect(() => {
    mountedRef.current = true;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        stopDictation();
        if (phaseRef.current !== "idle") stopLive("background", false);
      }
    });
    return () => {
      mountedRef.current = false;
      sub.remove();
      stopDictation();
      clearBridgeTimer();
      offerAbortRef.current?.abort();
      clearLiveRefine();
      if (updatedFlashTimerRef.current) clearTimeout(updatedFlashTimerRef.current);
      if (phaseRef.current !== "idle") {
        postToBridge({ type: "STOP", cause: "unmount" });
      }
    };
  }, []);

  useEffect(() => {
    if (!pendingAutoGenerate || phase !== "idle" || refining) return;
    setPendingAutoGenerate(false);
    onGenerateDraft(toStudioDraft(craftRef.current, costsRef.current, stockRef.current));
  }, [pendingAutoGenerate, phase, refining]);

  function handleClose() {
    stopDictation();
    if (phaseRef.current !== "idle") stopLive("close", false);
    close();
  }

  function handleEditCosts() {
    stopDictation();
    if (phaseRef.current !== "idle") stopLive("edit_costs", false);
    apply(toStudioDraft(craftRef.current, costsRef.current, stockRef.current), "COSTS");
  }

  function handleClassicForm() {
    stopDictation();
    if (phaseRef.current !== "idle") stopLive("classic", false);
    apply(toStudioDraft(craftRef.current, costsRef.current, stockRef.current), "PHOTO");
  }

  function handleGenerate() {
    if (busy || dictating) return;
    onGenerateDraft(toStudioDraft(craftRef.current, costsRef.current, stockRef.current));
  }

  const canRefine = !busy && !dictating && (craft.notes.trim().length > 0 || hasTranscript);
  const orbHeadline = refining
    ? tr("Filling your fields…", "ఫీల్డ్స్ నింపుతున్నాను…")
    : phase === "connecting"
    ? tr("Connecting to Gemini…", "Gemini కి కనెక్ట్ అవుతోంది…")
    : active
    ? muted
      ? tr("Microphone muted", "మైక్ మ్యూట్‌లో ఉంది")
      : tr("Listening live…", "వింటున్నాను… మాట్లాడండి")
    : tr("Ready to talk", "మాట్లాడటానికి సిద్ధం");

  const ring1Scale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] });
  const ring1Opacity = pulseAnim.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.35, 0.14, 0] });
  const ring2Scale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] });
  const ring2Opacity = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] });

  return (
    <Modal visible animationType="slide" onRequestClose={handleClose}>
      <SafeAreaView style={s.safe}>
        {/* Hidden Chromium WebRTC engine kept mounted & warm whenever modal is open */}
        <View style={s.hiddenBridge} pointerEvents="none">
          <WebViewComponent
            key={bridgeKey}
            ref={webViewRef}
            source={{ html: LIVE_WEBRTC_HTML, baseUrl: "https://localhost/" }}
            javaScriptEnabled
            domStorageEnabled={false}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            mediaCapturePermissionGrantType="grant"
            mixedContentMode="never"
            allowFileAccess={false}
            allowUniversalAccessFromFileURLs={false}
            originWhitelist={["https://localhost*", "about:blank"]}
            onShouldStartLoadWithRequest={(req: any) => {
              const url = String(req?.url || "");
              return url === "about:blank" || url.startsWith("https://localhost");
            }}
            onMessage={handleBridgeMessage}
            onRenderProcessGone={handleBridgeReset}
            onContentProcessDidTerminate={handleBridgeReset}
            onError={() => {
              if (phaseRef.current !== "idle") finalizeSession(explainLiveFailure(null), false);
            }}
          />
        </View>

        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.flex}>
          {/* Top Header */}
          <View style={s.header}>
            <View style={s.headerLeft}>
              <View style={s.brandIcon}>
                <Ionicons name="sparkles" size={18} color="#FFFFFF" />
              </View>
              <View>
                <Text style={s.headerTitle}>{tr("Gemini Live", "జెమినీ లైవ్")}</Text>
                <Text style={s.headerSubtitle}>
                  {activeStep === "PHOTO"
                    ? tr("Step 1 · Craft Photo", "దశ 1 · ఫోటో")
                    : tr("Step 2 · Voice & Auto-fill", "దశ 2 · వాయిస్ & ఆటో-ఫిల్")}
                </Text>
              </View>
            </View>
            <View style={s.headerRight}>
              <Pressable
                disabled={busy || dictating}
                onPress={() => setLangMenuOpen(true)}
                style={[s.langPill, (busy || dictating) && s.disabled]}
              >
                <Ionicons name="globe-outline" size={14} color={theme.colors.primary} />
                <Text style={s.langPillText}>{SHORT_LANG_LABELS[language] || "English"}</Text>
                <Ionicons name="chevron-down" size={13} color={theme.colors.inkMuted} />
              </Pressable>
              <Pressable onPress={handleClose} accessibilityLabel="Close" hitSlop={10} style={s.closeCircle}>
                <Ionicons name="close" size={20} color={theme.colors.ink} />
              </Pressable>
            </View>
          </View>

          {/* 2-Step Segmented Stepper */}
          <View style={s.stepper}>
            <Pressable
              disabled={busy || dictating}
              onPress={() => setActiveStep("PHOTO")}
              style={[s.stepPill, activeStep === "PHOTO" && s.stepPillActive]}
            >
              <View style={[s.stepNum, (activeStep === "PHOTO" || hasPhoto) && s.stepNumActive]}>
                {hasPhoto && activeStep !== "PHOTO" ? (
                  <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                ) : (
                  <Text style={[s.stepNumText, activeStep === "PHOTO" && s.stepNumTextActive]}>1</Text>
                )}
              </View>
              <Text style={[s.stepPillLabel, activeStep === "PHOTO" && s.stepPillLabelActive]}>
                {tr("Craft photo", "ఫోటో")}
              </Text>
            </Pressable>
            <View style={s.stepConnector} />
            <Pressable
              disabled={busy || dictating}
              onPress={() => setActiveStep("LIVE")}
              style={[s.stepPill, activeStep === "LIVE" && s.stepPillActive]}
            >
              <View style={[s.stepNum, activeStep === "LIVE" && s.stepNumActive]}>
                <Text style={[s.stepNumText, activeStep === "LIVE" && s.stepNumTextActive]}>2</Text>
              </View>
              <Text style={[s.stepPillLabel, activeStep === "LIVE" && s.stepPillLabelActive]}>
                {tr("Talk & fill", "మాట్లాడి నింపండి")}
              </Text>
            </Pressable>
          </View>

          {activeStep === "PHOTO" ? (
            <ScrollView contentContainerStyle={s.photoContainer} showsVerticalScrollIndicator={false}>
              {hasPhoto && photoPreview ? (
                <View style={s.photoCardReady}>
                  <View style={s.heroImgWrap}>
                    <Image source={{ uri: photoPreview }} style={s.heroImg} resizeMode="cover" />
                    <View style={s.photoCountBadge}>
                      <Ionicons name="images" size={12} color="#FFFFFF" />
                      <Text style={s.photoCountText}>
                        {Math.max(1, photoCount)} / 4
                      </Text>
                    </View>
                  </View>
                  <Text style={s.photoHeading}>{tr("Photo ready for Gemini", "ఫోటో సిద్ధంగా ఉంది")}</Text>
                  <Text style={s.photoDesc}>
                    {tr(
                      "Gemini will look at this craft photo while listening to your voice and auto-filling your listing.",
                      "మీ వాయిస్ వింటూ ఈ ఫోటో ఆధారంగా Gemini మీ వివరాలను ఆటోమేటిక్‌గా నింపుతుంది."
                    )}
                  </Text>
                  <View style={s.photoBtnGrid}>
                    <Pressable
                      disabled={photoBusy}
                      onPress={() => void onSnapPhoto()}
                      style={({ pressed }) => [s.photoTile, pressed && s.pressed, photoBusy && s.disabled]}
                    >
                      <Ionicons name="camera-outline" size={20} color={theme.colors.primary} />
                      <Text style={s.photoTileText}>{tr("Retake", "కెమెరా")}</Text>
                    </Pressable>
                    <Pressable
                      disabled={photoBusy}
                      onPress={() => void onPickPhoto()}
                      style={({ pressed }) => [s.photoTile, pressed && s.pressed, photoBusy && s.disabled]}
                    >
                      <Ionicons name="images-outline" size={20} color={theme.colors.primary} />
                      <Text style={s.photoTileText}>{tr("Change", "మార్చు")}</Text>
                    </Pressable>
                  </View>
                  <Pressable
                    onPress={() => setActiveStep("LIVE")}
                    style={({ pressed }) => [s.primaryCta, s.fullWidth, pressed && s.pressed]}
                  >
                    <Text style={s.primaryCtaText}>{tr("Continue to Gemini Live", "Gemini Live కు వెళ్లండి")}</Text>
                    <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                  </Pressable>
                </View>
              ) : (
                <View style={s.photoCardEmpty}>
                  <View style={s.dropzoneIcon}>
                    <Ionicons name="camera" size={34} color={theme.colors.primary} />
                  </View>
                  <Text style={s.photoHeading}>{tr("Show us your craft", "మీ వస్తువు ఫోటో పెట్టండి")}</Text>
                  <Text style={s.photoDesc}>
                    {tr(
                      "Snap or choose a clear photo, then talk naturally in your language to auto-fill product name, materials & costs.",
                      "స్పష్టమైన ఫోటో పెట్టి మీ భాషలో సహజంగా మాట్లాడండి — పేరు, మెటీరియల్, ఖర్చులు ఆటోమేటిక్‌గా నిండుతాయి."
                    )}
                  </Text>

                  <View style={s.photoBtnGrid}>
                    <Pressable
                      disabled={photoBusy}
                      onPress={() => void onSnapPhoto()}
                      style={({ pressed }) => [s.photoTilePrimary, pressed && s.pressed, photoBusy && s.disabled]}
                    >
                      {photoBusy ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Ionicons name="camera" size={24} color="#FFFFFF" />
                      )}
                      <Text style={s.photoTilePrimaryText}>{tr("Take photo", "కెమెరా")}</Text>
                    </Pressable>
                    <Pressable
                      disabled={photoBusy}
                      onPress={() => void onPickPhoto()}
                      style={({ pressed }) => [s.photoTile, pressed && s.pressed, photoBusy && s.disabled]}
                    >
                      <Ionicons name="images" size={24} color={theme.colors.primary} />
                      <Text style={s.photoTileText}>{tr("Gallery", "గ్యాలరీ")}</Text>
                    </Pressable>
                  </View>

                  <Pressable
                    disabled={photoBusy}
                    onPress={() => setActiveStep("LIVE")}
                    style={s.skipPill}
                  >
                    <Text style={s.skipPillText}>{tr("Continue without photo", "ఫోటో లేకుండా కొనసాగండి")}</Text>
                    <Ionicons name="chevron-forward" size={14} color={theme.colors.inkMuted} />
                  </Pressable>
                </View>
              )}

              <Pressable disabled={photoBusy} onPress={handleClassicForm} style={s.classicLink}>
                <Text style={s.classicLinkText}>{tr("Switch to classic manual form", "పాత ఫారం వాడండి")}</Text>
              </Pressable>
            </ScrollView>
          ) : (
            <ScrollView
              contentContainerStyle={s.liveScroll}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* Compact Craft Photo Bar */}
              <Pressable
                disabled={busy || dictating}
                onPress={() => setActiveStep("PHOTO")}
                style={({ pressed }) => [s.photoStrip, pressed && s.pressed]}
              >
                {photoPreview ? (
                  <Image source={{ uri: photoPreview }} style={s.stripThumb} resizeMode="cover" />
                ) : (
                  <View style={s.stripIcon}>
                    <Ionicons name="camera-outline" size={20} color={theme.colors.primary} />
                  </View>
                )}
                <View style={s.stripBody}>
                  <Text style={s.stripTitle}>
                    {photoPreview
                      ? tr(
                          `${Math.max(1, photoCount)} craft photo${photoCount > 1 ? "s" : ""} attached`,
                          `${Math.max(1, photoCount)} ఫోటో${photoCount > 1 ? "లు" : ""} జత చేయబడింది`
                        )
                      : tr("Add a craft photo (optional)", "ఫోటో జోడించండి (ఐచ్ఛికం)")}
                  </Text>
                  <Text style={s.stripSub}>
                    {tr("Tap to preview, retake or change", "చూడటానికి లేదా మార్చడానికి నొక్కండి")}
                  </Text>
                </View>
                <View style={s.stripAction}>
                  <Text style={s.stripActionText}>{photoPreview ? tr("Change", "మార్చు") : tr("Add", "జోడించు")}</Text>
                </View>
              </Pressable>

              {/* Hero Voice Orb Card */}
              <View
                style={[
                  s.heroVoiceCard,
                  active && !muted && s.heroVoiceCardLive,
                  (phase === "connecting" || refining) && s.heroVoiceCardBusy,
                ]}
              >
                <View style={s.statusBadgeRow}>
                  <View
                    style={[
                      s.statusChip,
                      active && !muted && s.statusChipLive,
                      (phase === "connecting" || refining) && s.statusChipBusy,
                    ]}
                  >
                    <View
                      style={[
                        s.statusDot,
                        active && !muted && s.statusDotLive,
                        (phase === "connecting" || refining) && s.statusDotBusy,
                      ]}
                    />
                    <Text
                      style={[
                        s.statusChipText,
                        active && !muted && s.statusChipTextLive,
                      ]}
                    >
                      {active
                        ? muted
                          ? tr("MUTED", "మ్యూట్")
                          : tr("LIVE", "లైవ్")
                        : phase === "connecting"
                        ? tr("CONNECTING", "కనెక్టింగ్")
                        : refining
                        ? tr("AUTO-FILLING", "నింపుతోంది")
                        : tr("VOICE STUDIO", "వాయిస్ స్టూడియో")}
                    </Text>
                  </View>
                </View>

                {/* Animated Voice Orb */}
                <View style={s.orbStage}>
                  {active && !muted && (
                    <>
                      <Animated.View
                        style={[
                          s.orbRing,
                          { transform: [{ scale: ring1Scale }], opacity: ring1Opacity },
                        ]}
                      />
                      <Animated.View
                        style={[
                          s.orbRing,
                          { transform: [{ scale: ring2Scale }], opacity: ring2Opacity },
                        ]}
                      />
                    </>
                  )}
                  <Pressable
                    onPress={() => {
                      if (!busy) void startLive();
                      else if (active) {
                        const next = !muted;
                        setMuted(next);
                        postToBridge({ type: "MUTE", muted: next });
                      }
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={orbHeadline}
                    style={({ pressed }) => [
                      s.orbButton,
                      active && !muted && s.orbButtonLive,
                      active && muted && s.orbButtonMuted,
                      (phase === "connecting" || refining) && s.orbButtonBusy,
                      pressed && s.pressed,
                    ]}
                  >
                    {phase === "connecting" || refining ? (
                      <ActivityIndicator size="large" color="#FFFFFF" />
                    ) : (
                      <Ionicons
                        name={active ? (muted ? "mic-off" : "mic") : "mic"}
                        size={32}
                        color="#FFFFFF"
                      />
                    )}
                  </Pressable>
                </View>

                <Text style={s.orbTitle}>{orbHeadline}</Text>

                {caption?.text ? (
                  <View style={s.captionBubble}>
                    <View
                      style={[
                        s.speakerPill,
                        caption.source === "user" ? s.speakerUser : s.speakerGemini,
                      ]}
                    >
                      <Text
                        style={[
                          s.speakerText,
                          caption.source === "user" ? s.speakerUserText : s.speakerGeminiText,
                        ]}
                      >
                        {caption.source === "user" ? tr("You", "మీరు") : "Gemini"}
                      </Text>
                    </View>
                    <Text style={s.captionBody}>{caption.text}</Text>
                  </View>
                ) : (
                  <Text style={s.orbHint}>
                    {active
                      ? tr(
                          "Tell Gemini the product name, materials, craft story & costs in rupees.",
                          "వస్తువు పేరు, మెటీరియల్, వివరాలతో పాటు ఖర్చులు సహజంగా చెప్పండి."
                        )
                      : tr(
                          "Tap the mic to speak naturally — details and costs fill automatically below.",
                          "మైక్ నొక్కి సహజంగా మాట్లాడండి — క్రింద అన్ని వివరాలు ఆటోమేటిక్‌గా నిండుతాయి."
                        )}
                  </Text>
                )}

                <View style={s.voiceActions}>
                  {!busy && (
                    <Pressable
                      onPress={() => void startLive()}
                      style={({ pressed }) => [s.primaryCta, s.voicePrimaryBtn, pressed && s.pressed]}
                    >
                      <Ionicons name="mic" size={18} color="#FFFFFF" />
                      <Text style={s.primaryCtaText}>
                        {tr("Start Gemini Live", "Gemini Live ప్రారంభించండి")}
                      </Text>
                    </Pressable>
                  )}
                  {active && (
                    <Pressable
                      onPress={() => {
                        const next = !muted;
                        setMuted(next);
                        postToBridge({ type: "MUTE", muted: next });
                      }}
                      style={({ pressed }) => [s.outlinePill, pressed && s.pressed]}
                    >
                      <Ionicons
                        name={muted ? "mic-off-outline" : "mic-outline"}
                        size={17}
                        color={theme.colors.ink}
                      />
                      <Text style={s.outlinePillText}>{muted ? tr("Unmute", "అన్‌మ్యూట్") : tr("Mute", "మ్యూట్")}</Text>
                    </Pressable>
                  )}
                  {phase !== "idle" && (
                    <Pressable
                      onPress={() => stopLive("user_stop", false)}
                      style={({ pressed }) => [s.endPill, pressed && s.pressed]}
                    >
                      <Ionicons name="call" size={16} color="#FFFFFF" style={{ transform: [{ rotate: "135deg" }] }} />
                      <Text style={s.endPillText}>
                        {active ? tr("End & Fill", "ముగించి నింపండి") : tr("Cancel", "రద్దు")}
                      </Text>
                    </Pressable>
                  )}
                  {playbackBlocked && (
                    <Pressable
                      onPress={() => {
                        postToBridge({ type: "RESUME_AUDIO" });
                        setPlaybackBlocked(false);
                      }}
                      style={({ pressed }) => [s.primaryCta, pressed && s.pressed]}
                    >
                      <Ionicons name="volume-high" size={18} color="#FFFFFF" />
                      <Text style={s.primaryCtaText}>{tr("Enable sound", "శబ్దం ఆన్")}</Text>
                    </Pressable>
                  )}
                </View>

                {!!error && (
                  <View style={s.errorBox}>
                    <Ionicons name="alert-circle" size={18} color={theme.colors.danger} style={{ marginTop: 1 }} />
                    <View style={{ flex: 1, gap: 6 }}>
                      <Text style={s.errorText}>{error}</Text>
                      <View style={s.errorActions}>
                        <Pressable
                          onPress={() => void startLive()}
                          style={s.errorActionChip}
                        >
                          <Text style={s.errorActionText}>{tr("Retry", "మళ్లీ")}</Text>
                        </Pressable>
                        {permissionBlocked && (
                          <Pressable
                            onPress={() => void Linking.openSettings()}
                            style={s.errorActionChip}
                          >
                            <Text style={s.errorActionText}>{tr("Open Settings", "సెట్టింగ్స్")}</Text>
                          </Pressable>
                        )}
                      </View>
                    </View>
                  </View>
                )}
              </View>

              {/* Grouped Listing Details Card */}
              <View style={s.card}>
                <View style={s.cardHeader}>
                  <View style={s.cardTitleWrap}>
                    <Ionicons name="document-text-outline" size={18} color={theme.colors.primary} />
                    <Text style={s.cardTitle}>{tr("Listing details", "వస్తువు వివరాలు")}</Text>
                  </View>
                  {autoFilling ? (
                    <View style={s.badgeUpdating}>
                      <ActivityIndicator size="small" color={theme.colors.primary} style={{ transform: [{ scale: 0.7 }] }} />
                      <Text style={s.badgeUpdatingText}>{tr("Updating…", "అప్‌డేట్…")}</Text>
                    </View>
                  ) : justUpdated ? (
                    <View style={s.badgeUpdated}>
                      <Ionicons name="checkmark-circle" size={13} color="#15803D" />
                      <Text style={s.badgeUpdatedText}>{tr("Auto-filled", "నిండింది")}</Text>
                    </View>
                  ) : null}
                </View>

                <View style={s.inputGroup}>
                  <View style={s.fieldLabelRow}>
                    <Text style={s.fieldLabel}>{tr("Product name", "వస్తువు పేరు")}</Text>
                    {craft.name.trim().length > 0 && <Ionicons name="checkmark-circle" size={15} color="#15803D" />}
                  </View>
                  <TextInput
                    editable={!busy}
                    value={craft.name}
                    maxLength={255}
                    onFocus={() => setFocusedField("name")}
                    onBlur={() => setFocusedField(null)}
                    onChangeText={(text) => updateCraftState({ name: text })}
                    placeholder={tr("e.g. Handwoven Flower Basket", "ఉదా: పూల బుట్ట")}
                    placeholderTextColor="#9A8C80"
                    style={[s.fieldInput, focusedField === "name" && s.fieldInputFocused]}
                  />
                </View>

                <View style={s.inputGroup}>
                  <View style={s.fieldLabelRow}>
                    <Text style={s.fieldLabel}>{tr("Materials", "మెటీరియల్స్")}</Text>
                    {craft.materials.trim().length > 0 && <Ionicons name="checkmark-circle" size={15} color="#15803D" />}
                  </View>
                  <TextInput
                    editable={!busy}
                    value={craft.materials}
                    maxLength={500}
                    onFocus={() => setFocusedField("materials")}
                    onBlur={() => setFocusedField(null)}
                    onChangeText={(text) => updateCraftState({ materials: text })}
                    placeholder={tr("e.g. Silk, natural dyes, clay", "ఉదా: ప్లాస్టిక్, పట్టు, రంగులు")}
                    placeholderTextColor="#9A8C80"
                    style={[s.fieldInput, focusedField === "materials" && s.fieldInputFocused]}
                  />
                </View>

                <View style={s.inputGroup}>
                  <View style={s.fieldLabelRow}>
                    <Text style={s.fieldLabel}>{tr("Craft details & story", "తయారీ వివరాలు")}</Text>
                    {craft.notes.trim().length > 0 && <Ionicons name="checkmark-circle" size={15} color="#15803D" />}
                  </View>
                  <View style={[s.textareaWrap, focusedField === "notes" && s.fieldInputFocused]}>
                    <TextInput
                      multiline
                      numberOfLines={3}
                      editable={!busy}
                      value={craft.notes}
                      onFocus={() => setFocusedField("notes")}
                      onBlur={() => setFocusedField(null)}
                      onChangeText={(text) => updateCraftState({ notes: text })}
                      placeholder={tr(
                        "Speak or type naturally — e.g. plastic flower basket, material 100, labour 200.",
                        "ఉదా: ప్లాస్టిక్ తో పూల బుట్ట చేశా, మెటీరియల్ 100, కూలీ 200."
                      )}
                      placeholderTextColor="#9A8C80"
                      style={s.textareaInput}
                      textAlignVertical="top"
                    />
                    <View style={s.textareaToolbar}>
                      <Pressable
                        disabled={busy}
                        onPress={() => void toggleDictation()}
                        style={[s.toolChip, dictating && s.toolChipActive, busy && s.disabled]}
                      >
                        <Ionicons
                          name={dictating ? "stop-circle" : "mic-outline"}
                          size={14}
                          color={dictating ? "#FFFFFF" : theme.colors.primary}
                        />
                        <Text style={[s.toolChipText, dictating && s.toolChipTextActive]}>
                          {dictating ? tr("Stop", "ఆపండి") : tr("Speak", "మాట్లాడండి")}
                        </Text>
                      </Pressable>
                      {canRefine && (
                        <Pressable
                          onPress={() => void refineDetails({ transcript: lastTranscriptRef.current, notes: craft.notes })}
                          style={s.toolChipHighlight}
                        >
                          <Ionicons name="sparkles" size={13} color={theme.colors.primary} />
                          <Text style={s.toolChipText}>{tr("Refine & fill", "ఆటో-ఫిల్")}</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                </View>
              </View>

              {/* Balanced Costs & Selling Price Card */}
              <View style={s.card}>
                <View style={s.cardHeader}>
                  <View style={s.cardTitleWrap}>
                    <Ionicons name="cash-outline" size={18} color={theme.colors.primary} />
                    <Text style={s.cardTitle}>{tr("Costs & price (₹)", "ఖర్చులు & ధర (₹)")}</Text>
                  </View>
                  {totalCost > 0 && (
                    <View style={s.totalBadge}>
                      <Text style={s.totalBadgeText}>
                        {tr("Total", "మొత్తం")} ₹{Math.round(totalCost)}
                      </Text>
                    </View>
                  )}
                </View>

                <View style={s.costGrid2x2}>
                  {COST_GRID_FIELDS.map(([key, enLabel, teLabel]) => (
                    <View key={key} style={s.costCell}>
                      <Text style={s.costLabel}>{tr(enLabel, teLabel)} (₹)</Text>
                      <View style={[s.rupeeInputWrap, focusedField === key && s.fieldInputFocused]}>
                        <Text style={s.rupeeSign}>₹</Text>
                        <TextInput
                          editable={!busy}
                          keyboardType="numeric"
                          value={costs[key]}
                          placeholder="0"
                          placeholderTextColor="#A89A92"
                          onFocus={() => setFocusedField(key)}
                          onBlur={() => setFocusedField(null)}
                          onChangeText={(text) => {
                            const clean = text.replace(/[^0-9.]/g, "");
                            updateCostsState({ [key]: clean });
                          }}
                          style={s.rupeeInput}
                        />
                      </View>
                    </View>
                  ))}
                </View>

                {/* Highlighted Selling Price Row */}
                <View style={[s.sellingPriceRow, focusedField === "selling_price" && s.fieldInputFocused]}>
                  <View style={s.sellingInfo}>
                    <Text style={s.sellingTitle}>{tr("Target selling price", "అమ్మే ధర (₹)")}</Text>
                    <Text style={s.sellingSub}>
                      {totalCost > 0
                        ? tr(`Min fair ₹${Math.round(totalCost * 1.2)} (+20%)`, `కనీస ధర ₹${Math.round(totalCost * 1.2)} (+20%)`)
                        : tr("Optional — AI can suggest one", "ఐచ్ఛికం — AI సూచిస్తుంది")}
                    </Text>
                  </View>
                  <View style={s.sellingInputWrap}>
                    <Text style={s.sellingRupee}>₹</Text>
                    <TextInput
                      editable={!busy}
                      keyboardType="numeric"
                      value={costs.selling_price}
                      placeholder="0"
                      placeholderTextColor="#A89A92"
                      onFocus={() => setFocusedField("selling_price")}
                      onBlur={() => setFocusedField(null)}
                      onChangeText={(text) => {
                        const clean = text.replace(/[^0-9.]/g, "");
                        updateCostsState({ selling_price: clean });
                      }}
                      style={s.sellingInput}
                    />
                  </View>
                </View>
              </View>
            </ScrollView>
          )}

          {/* Spacious Sticky Footer Bar */}
          {activeStep === "LIVE" && (
            <View style={s.footer}>
              <Pressable
                disabled={busy || dictating}
                onPress={() => setActiveStep("PHOTO")}
                accessibilityLabel="Back to photo"
                style={[s.footerIconBtn, (busy || dictating) && s.disabled]}
              >
                <Ionicons name="image-outline" size={20} color={theme.colors.inkMuted} />
              </Pressable>
              <Pressable
                disabled={busy || dictating}
                onPress={handleEditCosts}
                style={[s.footerGhostBtn, (busy || dictating) && s.disabled]}
              >
                <Text style={s.footerGhostText}>{tr("Costs", "ఖర్చులు")}</Text>
              </Pressable>
              <Pressable
                disabled={busy || dictating}
                onPress={handleGenerate}
                style={({ pressed }) => [
                  s.primaryCta,
                  s.footerPrimaryBtn,
                  (busy || dictating) && s.disabled,
                  pressed && s.pressed,
                ]}
              >
                <Text style={s.primaryCtaText} numberOfLines={1}>
                  {tr("Generate draft", "డ్రాఫ్ట్ తయారు")}
                </Text>
                <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
              </Pressable>
            </View>
          )}
        </KeyboardAvoidingView>

        {/* Bottom-Sheet Language Picker */}
        <Modal visible={langMenuOpen} transparent animationType="slide" onRequestClose={() => setLangMenuOpen(false)}>
          <Pressable style={s.sheetBackdrop} onPress={() => setLangMenuOpen(false)}>
            <Pressable style={s.sheetCard} onPress={() => {}}>
              <View style={s.sheetHandle} />
              <Text style={s.sheetTitle}>{tr("Choose speaking language", "మాట్లాడే భాష ఎంచుకోండి")}</Text>
              {Object.entries(LIVE_LANGUAGES).map(([code, label]) => (
                <Pressable
                  key={code}
                  onPress={() => {
                    setLanguage(code);
                    setLangMenuOpen(false);
                  }}
                  style={[s.sheetRow, language === code && s.sheetRowActive]}
                >
                  <Text style={[s.sheetRowText, language === code && s.sheetRowTextActive]}>{label}</Text>
                  {language === code && <Ionicons name="checkmark-circle" size={20} color={theme.colors.primary} />}
                </Pressable>
              ))}
            </Pressable>
          </Pressable>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#FCF9F8" },
  flex: { flex: 1 },
  // Kept at tiny non-zero size & opacity 0.01 so Android WebView does not throttle media/audio capture.
  hiddenBridge: { position: "absolute", left: 0, bottom: 0, width: 2, height: 2, opacity: 0.01, overflow: "hidden" },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.88, transform: [{ scale: 0.985 }] },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#EFE6DC",
  },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  brandIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 17, fontWeight: "800", color: theme.colors.ink, letterSpacing: -0.2 },
  headerSubtitle: { fontSize: 11, fontWeight: "600", color: theme.colors.inkSubtle, marginTop: 1 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  langPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E8DDD2",
    backgroundColor: "#FAF7F2",
  },
  langPillText: { fontSize: 12, fontWeight: "700", color: theme.colors.ink },
  closeCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: "#E8DDD2",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FAF7F2",
  },

  stepper: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#F2EAE1",
    gap: 8,
  },
  stepPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#F7F2EC",
  },
  stepPillActive: { backgroundColor: "#FBF0EA", borderWidth: 1, borderColor: "#E9C7B7" },
  stepNum: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#D8CBC0",
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumActive: { backgroundColor: theme.colors.primary },
  stepNumText: { fontSize: 11, fontWeight: "800", color: "#58483B" },
  stepNumTextActive: { color: "#FFFFFF" },
  stepPillLabel: { fontSize: 12, fontWeight: "700", color: theme.colors.inkMuted },
  stepPillLabelActive: { color: theme.colors.primary },
  stepConnector: { width: 12, height: 2, borderRadius: 1, backgroundColor: "#E6DBD0" },

  photoContainer: { flexGrow: 1, padding: 20, justifyContent: "center", gap: 14 },
  photoCardEmpty: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#DEC8B8",
    padding: 24,
    alignItems: "center",
    gap: 12,
    ...theme.shadows.sm,
  },
  photoCardReady: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#ECE3D8",
    padding: 16,
    alignItems: "center",
    gap: 12,
    ...theme.shadows.md,
  },
  heroImgWrap: { width: "100%", height: 230, borderRadius: 18, overflow: "hidden", backgroundColor: "#F5EFEB" },
  heroImg: { width: "100%", height: "100%" },
  photoCountBadge: {
    position: "absolute",
    top: 12,
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(28, 25, 23, 0.72)",
  },
  photoCountText: { fontSize: 11, fontWeight: "800", color: "#FFFFFF" },
  dropzoneIcon: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: "#FBF0EA",
    borderWidth: 1,
    borderColor: "#EED5C7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  photoHeading: { fontSize: 21, fontWeight: "800", color: theme.colors.ink, textAlign: "center", letterSpacing: -0.3 },
  photoDesc: { fontSize: 13, lineHeight: 20, color: theme.colors.inkMuted, textAlign: "center", maxWidth: 310 },
  photoBtnGrid: { flexDirection: "row", gap: 10, width: "100%", marginTop: 4 },
  photoTilePrimary: {
    flex: 1,
    minHeight: 54,
    borderRadius: 16,
    backgroundColor: theme.colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
    ...theme.shadows.sm,
  },
  photoTilePrimaryText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  photoTile: {
    flex: 1,
    minHeight: 54,
    borderRadius: 16,
    backgroundColor: "#FAF7F2",
    borderWidth: 1,
    borderColor: "#DFD3C6",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
  },
  photoTileText: { color: theme.colors.primary, fontSize: 14, fontWeight: "800" },
  skipPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: "#F7F2EC",
    marginTop: 4,
  },
  skipPillText: { fontSize: 13, fontWeight: "700", color: theme.colors.inkMuted },
  classicLink: { alignSelf: "center", paddingVertical: 8 },
  classicLinkText: { fontSize: 12, fontWeight: "700", color: theme.colors.inkSubtle, textDecorationLine: "underline" },

  liveScroll: { padding: 14, gap: 14, paddingBottom: 28 },
  photoStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#ECE3D8",
    ...theme.shadows.sm,
  },
  stripThumb: { width: 48, height: 48, borderRadius: 12 },
  stripIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#FBF0EA",
    alignItems: "center",
    justifyContent: "center",
  },
  stripBody: { flex: 1 },
  stripTitle: { fontSize: 13, fontWeight: "700", color: theme.colors.ink },
  stripSub: { fontSize: 11, color: theme.colors.inkSubtle, marginTop: 2 },
  stripAction: {
    borderRadius: 999,
    backgroundColor: "#FBF0EA",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  stripActionText: { fontSize: 11, fontWeight: "800", color: theme.colors.primary },

  heroVoiceCard: {
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#EEDFD2",
    paddingHorizontal: 18,
    paddingVertical: 18,
    alignItems: "center",
    gap: 10,
    ...theme.shadows.md,
  },
  heroVoiceCardLive: { borderColor: "#86EFAC", backgroundColor: "#F6FEF9" },
  heroVoiceCardBusy: { borderColor: "#FCD34D", backgroundColor: "#FFFDF5" },
  statusBadgeRow: { alignSelf: "center" },
  statusChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "#F7EFE8",
  },
  statusChipLive: { backgroundColor: "#DCFCE7" },
  statusChipBusy: { backgroundColor: "#FEF3C7" },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors.primary },
  statusDotLive: { backgroundColor: "#15803D" },
  statusDotBusy: { backgroundColor: "#B45309" },
  statusChipText: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.9, color: "#7B2E10" },
  statusChipTextLive: { color: "#15803D" },

  orbStage: { width: 112, height: 112, alignItems: "center", justifyContent: "center", marginVertical: 2 },
  orbRing: {
    position: "absolute",
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: "#22C55E",
  },
  orbButton: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
    ...theme.shadows.lg,
  },
  orbButtonLive: { backgroundColor: "#15803D" },
  orbButtonMuted: { backgroundColor: "#57534E" },
  orbButtonBusy: { backgroundColor: "#B45309" },

  orbTitle: { fontSize: 18, fontWeight: "800", color: theme.colors.ink, textAlign: "center", letterSpacing: -0.2 },
  orbHint: { fontSize: 13, lineHeight: 19, color: theme.colors.inkMuted, textAlign: "center", maxWidth: 290 },
  captionBubble: {
    width: "100%",
    borderRadius: 16,
    backgroundColor: "#FAF7F2",
    borderWidth: 1,
    borderColor: "#E8DDD2",
    padding: 12,
    gap: 6,
  },
  speakerPill: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  speakerUser: { backgroundColor: "#FBF0EA" },
  speakerGemini: { backgroundColor: "#E0F2FE" },
  speakerText: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.5, textTransform: "uppercase" },
  speakerUserText: { color: theme.colors.primary },
  speakerGeminiText: { color: "#0369A1" },
  captionBody: { fontSize: 14, lineHeight: 21, color: theme.colors.ink, fontWeight: "500" },

  voiceActions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10, width: "100%", marginTop: 4 },
  voicePrimaryBtn: { width: "100%" },
  primaryCta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    ...theme.shadows.sm,
  },
  primaryCtaText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  fullWidth: { width: "100%" },
  outlinePill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#DCD0C4",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
  },
  outlinePillText: { fontSize: 14, fontWeight: "700", color: theme.colors.ink },
  endPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: theme.colors.danger,
    paddingHorizontal: 18,
  },
  endPillText: { fontSize: 14, fontWeight: "800", color: "#FFFFFF" },

  errorBox: {
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderRadius: 14,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    padding: 12,
    marginTop: 4,
  },
  errorText: { fontSize: 12, lineHeight: 18, color: theme.colors.danger, fontWeight: "600" },
  errorActions: { flexDirection: "row", gap: 8 },
  errorActionChip: {
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#FCA5A5",
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  errorActionText: { fontSize: 11, fontWeight: "800", color: theme.colors.danger },

  card: {
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#ECE3D8",
    padding: 16,
    gap: 12,
    ...theme.shadows.sm,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardTitleWrap: { flexDirection: "row", alignItems: "center", gap: 7 },
  cardTitle: { fontSize: 15, fontWeight: "800", color: theme.colors.ink },
  badgeUpdating: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    borderRadius: 999,
    backgroundColor: "#FBF0EA",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeUpdatingText: { fontSize: 11, fontWeight: "700", color: theme.colors.primary },
  badgeUpdated: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeUpdatedText: { fontSize: 11, fontWeight: "700", color: "#15803D" },
  totalBadge: {
    borderRadius: 999,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  totalBadgeText: { fontSize: 11, fontWeight: "800", color: "#15803D" },

  inputGroup: { gap: 5 },
  fieldLabelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: theme.colors.inkMuted },
  fieldInput: {
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E4D9CE",
    backgroundColor: "#FAF7F2",
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: theme.colors.ink,
    fontWeight: "500",
  },
  fieldInputFocused: { borderColor: theme.colors.primary, backgroundColor: "#FFFFFF" },
  textareaWrap: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E4D9CE",
    backgroundColor: "#FAF7F2",
    overflow: "hidden",
  },
  textareaInput: {
    minHeight: 82,
    paddingHorizontal: 13,
    paddingTop: 11,
    paddingBottom: 6,
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.ink,
  },
  textareaToolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: "#EDE3D8",
    backgroundColor: "#F6F0E8",
  },
  toolChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2D4C6",
  },
  toolChipActive: { backgroundColor: theme.colors.danger, borderColor: theme.colors.danger },
  toolChipHighlight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#FBF0EA",
    borderWidth: 1,
    borderColor: "#E9C7B7",
  },
  toolChipText: { fontSize: 12, fontWeight: "700", color: theme.colors.primary },
  toolChipTextActive: { color: "#FFFFFF" },

  costGrid2x2: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 },
  costCell: { width: "48.2%", gap: 5 },
  costLabel: { fontSize: 11, fontWeight: "700", color: theme.colors.inkMuted },
  rupeeInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E4D9CE",
    backgroundColor: "#FAF7F2",
    paddingHorizontal: 10,
  },
  rupeeSign: { fontSize: 14, fontWeight: "700", color: theme.colors.inkSubtle, marginRight: 4 },
  rupeeInput: { flex: 1, paddingVertical: 10, fontSize: 14, fontWeight: "700", color: theme.colors.ink },

  sellingPriceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#F3D9A4",
    backgroundColor: "#FFF9EE",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  sellingInfo: { flex: 1 },
  sellingTitle: { fontSize: 13, fontWeight: "800", color: "#6A4300" },
  sellingSub: { fontSize: 11, fontWeight: "600", color: "#8A6216", marginTop: 2 },
  sellingInputWrap: {
    width: 116,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "#E7C580",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 10,
  },
  sellingRupee: { fontSize: 15, fontWeight: "800", color: "#835500", marginRight: 4 },
  sellingInput: { flex: 1, paddingVertical: 8, fontSize: 15, fontWeight: "800", color: theme.colors.ink, textAlign: "right" },

  footer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#EDE3D8",
    backgroundColor: "#FFFFFF",
    gap: 8,
  },
  footerIconBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E4D9CE",
    backgroundColor: "#FAF7F2",
    alignItems: "center",
    justifyContent: "center",
  },
  footerGhostBtn: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E4D9CE",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  footerGhostText: { fontSize: 13, fontWeight: "700", color: theme.colors.inkMuted },
  footerPrimaryBtn: { flex: 1, minHeight: 46, paddingHorizontal: 14 },

  sheetBackdrop: { flex: 1, backgroundColor: "rgba(28, 25, 23, 0.42)", justifyContent: "flex-end" },
  sheetCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 6,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#DDD2C7",
    marginBottom: 8,
  },
  sheetTitle: { fontSize: 16, fontWeight: "800", color: theme.colors.ink, marginBottom: 4 },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 14,
  },
  sheetRowActive: { backgroundColor: "#FBF0EA" },
  sheetRowText: { fontSize: 15, fontWeight: "600", color: theme.colors.ink },
  sheetRowTextActive: { color: theme.colors.primary, fontWeight: "800" },
});
