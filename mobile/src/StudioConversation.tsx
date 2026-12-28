import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Image,
  KeyboardAvoidingView,
  Modal,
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
import {
  LIVE_LANGUAGES,
  LIVE_WEBRTC_HTML,
  LiveCosts,
  LiveCraft,
  LiveTranscriptTurn,
  createLiveEventParser,
  explainLiveFailure,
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

const COST_FIELDS: Array<[keyof LiveCosts, string]> = [
  ["material", "Material (₹)"],
  ["labour", "Labour (₹)"],
  ["packaging", "Packaging (₹)"],
  ["other", "Other (₹)"],
  ["selling_price", "Selling (₹)"],
];

const SHORT_LANG_LABELS: Record<string, string> = {
  te: "తెలుగు",
  en: "English",
  hi: "हिन्दी",
  ta: "தமிழ்",
  bn: "বাংলা",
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

// Unified mobile APK flow matching web StudioTalk + CatalogVoice:
// Step 1 upload craft photo -> Step 2 Gemini Live WebRTC voice & auto-fill screen.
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

  const [skipPhoto, setSkipPhoto] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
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
  const [hasTranscript, setHasTranscript] = useState(false);
  const [pendingAutoGenerate, setPendingAutoGenerate] = useState(false);

  const webViewRef = useRef<any>(null);
  const bridgeReadyRef = useRef(false);
  const pendingBridgeMsgRef = useRef<Record<string, unknown> | null>(null);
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

  langRef.current = language;
  const active = phase === "live";
  const busy = phase !== "idle" || refining;
  const showPhotoStep = photoCount === 0 && !photoPreview && !skipPhoto;

  const totalCost =
    (Number(costs.material) || 0) +
    (Number(costs.labour) || 0) +
    (Number(costs.packaging) || 0) +
    (Number(costs.other) || 0);

  function postToBridge(message: Record<string, unknown>) {
    if (!webViewRef.current || !bridgeReadyRef.current) {
      if (message.type === "START") pendingBridgeMsgRef.current = message;
      return;
    }
    const script = `window.__artisanLive && window.__artisanLive(${JSON.stringify(message)}); true;`;
    webViewRef.current.injectJavaScript(script);
  }

  function flashUpdated() {
    if (!mountedRef.current) return;
    setJustUpdated(true);
    if (updatedFlashTimerRef.current) clearTimeout(updatedFlashTimerRef.current);
    updatedFlashTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setJustUpdated(false);
    }, 2000);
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
        setError(tr("Could not auto-refine right now. Your notes are still here to edit.", "ఇప్పుడు ఆటో-రిఫైన్ కాలేదు. మీరు క్రింద ఎడిట్ చేయవచ్చు."));
      }
    } finally {
      if (mountedRef.current) {
        setRefining(false);
        if (afterAutoGenerate) setPendingAutoGenerate(true);
      }
    }
  }

  function finalizeSession(reasonMessage: string, autoGenerate = false, sessionToFinish = sessionIdRef.current) {
    if (endedSessionRef.current === sessionToFinish) return;
    endedSessionRef.current = sessionToFinish;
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

    const notes = craftRef.current.notes || "";
    if (transcript.length > 0 || notes.trim().length > 0) {
      void refineDetails({ transcript, notes, afterAutoGenerate: autoGenerate });
    } else if (autoGenerate) {
      setPendingAutoGenerate(true);
    }
  }

  function stopLive(cause = "user_stop", autoGenerate = false) {
    pendingBridgeMsgRef.current = null;
    const currentSession = sessionIdRef.current;
    postToBridge({ type: "STOP", cause });
    finalizeSession("", autoGenerate, currentSession);
  }

  async function startLive() {
    if (phaseRef.current !== "idle" || refining) return;
    setError("");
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
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!mountedRef.current || sessionIdRef.current !== mySession) return;
      if (!perm?.granted) {
        finalizeSession(explainLiveFailure({ name: "NotAllowedError" }), false, mySession);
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

      postToBridge({
        type: "START",
        picture,
        craft: craftRef.current,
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
        const err = Object.assign(new Error("Voice negotiation failed"), { status: response.status });
        throw err;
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
      if (pendingBridgeMsgRef.current) {
        const queued = pendingBridgeMsgRef.current;
        pendingBridgeMsgRef.current = null;
        postToBridge(queued);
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
      finalizeSession(explainLiveFailure({ name: msg.name, message: msg.message }), false);
    } else if (msg.type === "ENDED") {
      let message = "";
      if (msg.reason === "timeout") {
        message = tr("Voice took too long to connect. Please try again.", "కనెక్ట్ అవ్వడానికి ఎక్కువ సమయం పట్టింది. మళ్లీ ప్రయత్నించండి.");
      } else if (msg.reason === "mic_ended") {
        message = tr("Your microphone disconnected. Try again.", "మైక్రోఫోన్ డిస్‌కనెక్ట్ అయింది. మళ్లీ ప్రయత్నించండి.");
      } else if (msg.reason === "unavailable") {
        message = tr("Voice is unavailable on this device. You can type below.", "ఈ ఫోన్‌లో వాయిస్ అందుబాటులో లేదు. క్రింద టైప్ చేయండి.");
      } else if (msg.reason === "error") {
        message = explainLiveFailure(null);
      }
      finalizeSession(message, false);
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background" && phaseRef.current !== "idle") {
        stopLive("background", false);
      }
    });
    return () => {
      mountedRef.current = false;
      sub.remove();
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
    if (phaseRef.current !== "idle") stopLive("close", false);
    close();
  }

  function handleEditCosts() {
    if (phaseRef.current !== "idle") stopLive("edit_costs", false);
    apply(toStudioDraft(craftRef.current, costsRef.current, stockRef.current), "COSTS");
  }

  function handleClassicForm() {
    if (phaseRef.current !== "idle") stopLive("classic", false);
    apply(toStudioDraft(craftRef.current, costsRef.current, stockRef.current), "PHOTO");
  }

  function handleGenerate() {
    if (busy) return;
    onGenerateDraft(toStudioDraft(craftRef.current, costsRef.current, stockRef.current));
  }

  const canRefine = !busy && (craft.notes.trim().length > 0 || hasTranscript);
  const statusText = refining
    ? tr("Refining your details…", "వివరాలు సరిచేస్తున్నా…")
    : phase === "connecting"
    ? tr("Connecting to Gemini…", "Gemini కి కనెక్ట్ అవుతోంది…")
    : active
    ? muted
      ? tr("Microphone muted", "మైక్ మ్యూట్‌లో ఉంది")
      : tr("Live · Mic on", "లైవ్ · మైక్ ఆన్")
    : tr("Gemini Live", "జెమినీ లైవ్");

  return (
    <Modal visible animationType="slide" onRequestClose={handleClose}>
      <SafeAreaView style={s.safe}>
        {/* Hidden Chromium WebRTC engine kept mounted whenever modal is open so it is warm before Start */}
        <View style={s.hiddenBridge} pointerEvents="none">
          <WebViewComponent
            ref={webViewRef}
            source={{ html: LIVE_WEBRTC_HTML, baseUrl: "https://localhost" }}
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
            onError={() => {
              if (phaseRef.current !== "idle") finalizeSession(explainLiveFailure(null), false);
            }}
          />
        </View>

        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={s.flex}>
          {/* Header */}
          <View style={s.header}>
            <View style={s.headerTitle}>
              <Ionicons name="pulse" size={22} color="#933D1E" />
              <Text style={s.headerText}>{tr("Gemini Live", "జెమినీ లైవ్")}</Text>
            </View>
            <View style={s.headerActions}>
              <Pressable
                disabled={busy}
                onPress={() => setLangMenuOpen(true)}
                style={[s.langBtn, busy && s.disabled]}
              >
                <Ionicons name="globe-outline" size={14} color="#933D1E" />
                <Text style={s.langBtnText}>{SHORT_LANG_LABELS[language] || "English"}</Text>
                <Ionicons name="chevron-down" size={14} color="#6B5B51" />
              </Pressable>
              <Pressable onPress={handleClose} accessibilityLabel="Close" hitSlop={10} style={s.closeBtn}>
                <Ionicons name="close" size={20} color="#58483B" />
              </Pressable>
            </View>
          </View>

          {showPhotoStep ? (
            <ScrollView contentContainerStyle={s.photoStep} showsVerticalScrollIndicator={false}>
              <View style={s.photoIconWrap}>
                <Ionicons name="camera" size={32} color="#933D1E" />
              </View>
              <Text style={s.stepEyebrow}>{tr("Step 1 of 2", "దశ 1 / 2")}</Text>
              <Text style={s.photoStepTitle}>
                {tr("Upload your craft photo first", "ముందుగా మీ వస్తువు ఫోటో అప్‌లోడ్ చేయండి")}
              </Text>
              <Text style={s.photoStepSub}>
                {tr(
                  "Upload a photo, then start Gemini Live to speak naturally and auto-fill product name, materials, details & costs.",
                  "ఫోటో అప్‌లోడ్ చేసి Gemini Live తో సహజంగా మాట్లాడండి — పేరు, మెటీరియల్, వివరాలు & ఖర్చులు ఆటోమేటిక్‌గా నిండుతాయి."
                )}
              </Text>

              <Pressable
                disabled={photoBusy}
                onPress={() => void onPickPhoto()}
                style={[s.primaryBtn, s.fullBtn, photoBusy && s.disabled]}
              >
                {photoBusy ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="images-outline" size={18} color="#FFFFFF" />
                )}
                <Text style={s.primaryBtnText}>
                  {photoBusy
                    ? tr("Uploading…", "అప్‌లోడ్ అవుతోంది…")
                    : tr("Upload photo & continue", "ఫోటో అప్‌లోడ్ చేసి కొనసాగండి")}
                </Text>
              </Pressable>

              <Pressable
                disabled={photoBusy}
                onPress={() => void onSnapPhoto()}
                style={[s.secondaryBtn, s.fullBtn, photoBusy && s.disabled]}
              >
                <Ionicons name="camera-outline" size={18} color="#933D1E" />
                <Text style={s.secondaryBtnText}>{tr("Take photo with camera", "కెమెరాతో ఫోటో తీయండి")}</Text>
              </Pressable>

              <Pressable disabled={photoBusy} onPress={() => setSkipPhoto(true)} style={s.linkBtn}>
                <Text style={s.linkUnderline}>
                  {tr("Continue without photo", "ఫోటో లేకుండా కొనసాగండి")}
                </Text>
              </Pressable>

              <Pressable disabled={photoBusy} onPress={handleClassicForm} style={s.linkBtn}>
                <Text style={s.subtleLink}>{tr("Use classic form", "పాత ఫారం వాడండి")}</Text>
              </Pressable>
            </ScrollView>
          ) : (
            <ScrollView
              contentContainerStyle={s.body}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* Photo strip */}
              <View style={s.photoStrip}>
                {photoPreview ? (
                  <Image source={{ uri: photoPreview }} style={s.thumb} resizeMode="cover" />
                ) : (
                  <View style={s.thumbPlaceholder}>
                    <Ionicons name="image-outline" size={22} color="#933D1E" />
                  </View>
                )}
                <View style={s.photoStripInfo}>
                  <Text style={s.photoStripTitle}>
                    {photoPreview
                      ? tr(
                          `${Math.max(1, photoCount)} photo${photoCount > 1 ? "s" : ""} ready`,
                          `${Math.max(1, photoCount)} ఫోటో${photoCount > 1 ? "లు" : ""} సిద్ధంగా ఉంది`
                        )
                      : tr("No photo added yet", "ఇంకా ఫోటో లేదు")}
                  </Text>
                  <Text style={s.photoStripSub}>
                    {photoPreview
                      ? tr("Tap Start Gemini Live to speak naturally.", "మాట్లాడటానికి Start Gemini Live నొక్కండి.")
                      : tr("Add a photo so Gemini can see your craft.", "Gemini చూడటానికి ఫోటో జోడించండి.")}
                  </Text>
                </View>
                <Pressable disabled={photoBusy || busy} onPress={() => void onPickPhoto()} style={s.changePhotoBtn}>
                  <Text style={s.changePhotoText}>
                    {photoPreview ? tr("Change", "మార్చు") : tr("Add photo", "ఫోటో")}
                  </Text>
                </Pressable>
              </View>

              {/* Live card */}
              <View style={s.liveCard}>
                <View style={s.liveHeader}>
                  <View style={s.statusRow}>
                    {refining || phase === "connecting" ? (
                      <ActivityIndicator size="small" color="#933D1E" />
                    ) : (
                      <Ionicons
                        name="pulse"
                        size={20}
                        color={active && !muted ? "#047857" : "#773318"}
                      />
                    )}
                    <Text style={[s.statusText, active && !muted && s.statusLive]}>{statusText}</Text>
                  </View>
                </View>

                <View style={s.captionBox}>
                  {refining ? (
                    <Text style={s.guidanceText}>
                      {tr(
                        "Neatly filling your product name, materials, craft details, and costs from what you said…",
                        "మీరు చెప్పిన వివరాలతో పేరు, మెటీరియల్, వివరాలు, ఖర్చులు నింపుతున్నాను…"
                      )}
                    </Text>
                  ) : caption?.text ? (
                    <Text style={s.captionText}>
                      <Text style={s.captionSpeaker}>
                        {caption.source === "user" ? tr("You ", "మీరు ") : "Gemini "}
                      </Text>
                      {caption.text}
                    </Text>
                  ) : (
                    <Text style={s.guidanceText}>
                      {active
                        ? tr(
                            "Speak naturally about your product, materials, and costs. When you end or say done, AI refines and fills every field.",
                            "మీ వస్తువు, మెటీరియల్, ఖర్చుల గురించి సహజంగా మాట్లాడండి. పూర్తయినప్పుడు End నొక్కండి లేదా done అనండి."
                          )
                        : tr(
                            "Speak naturally in your language — Gemini listens and neatly fills product name, materials, details, and costs.",
                            "మీ భాషలో సహజంగా మాట్లాడండి — పేరు, మెటీరియల్, వివరాలు, ఖర్చులు ఆటోమేటిక్‌గా నిండుతాయి."
                          )}
                    </Text>
                  )}
                </View>

                <View style={s.liveControls}>
                  {!busy && (
                    <Pressable onPress={() => void startLive()} style={s.primaryBtn}>
                      <Ionicons name="mic" size={18} color="#FFFFFF" />
                      <Text style={s.primaryBtnText}>Start Gemini Live</Text>
                    </Pressable>
                  )}
                  {active && (
                    <Pressable
                      onPress={() => {
                        const next = !muted;
                        setMuted(next);
                        postToBridge({ type: "MUTE", muted: next });
                      }}
                      style={s.secondaryBtn}
                    >
                      <Ionicons name={muted ? "mic-off" : "mic"} size={17} color="#2A1E17" />
                      <Text style={s.secondaryBtnDark}>{muted ? "Unmute" : "Mute"}</Text>
                    </Pressable>
                  )}
                  {phase !== "idle" && (
                    <Pressable onPress={() => stopLive("user_stop", false)} style={s.endBtn}>
                      <Ionicons name="call" size={17} color="#FFFFFF" style={{ transform: [{ rotate: "135deg" }] }} />
                      <Text style={s.primaryBtnText}>{active ? "End conversation" : "Cancel"}</Text>
                    </Pressable>
                  )}
                  {playbackBlocked && (
                    <Pressable
                      onPress={() => {
                        postToBridge({ type: "RESUME_AUDIO" });
                        setPlaybackBlocked(false);
                      }}
                      style={s.primaryBtn}
                    >
                      <Ionicons name="volume-high" size={18} color="#FFFFFF" />
                      <Text style={s.primaryBtnText}>Enable sound</Text>
                    </Pressable>
                  )}
                </View>

                {!busy && (
                  <Text style={s.privacyHint}>
                    {tr(
                      "Gemini receives your voice and notes" + (photoPreview ? " plus a small craft photo" : "") + " when you start.",
                      "మీరు ప్రారంభించినప్పుడు మీ వాయిస్, నోట్స్" + (photoPreview ? " మరియు చిన్న ఫోటో" : "") + " Gemini కి వెళ్తాయి."
                    )}
                  </Text>
                )}
                {!!error && <Text style={s.errorText}>{error}</Text>}
              </View>

              {/* Craft details */}
              <View style={s.fieldBlock}>
                <View style={s.labelRow}>
                  <Text style={s.label}>{tr("Craft details", "వస్తువు వివరాలు")}</Text>
                  <View style={s.badgeRow}>
                    {autoFilling ? (
                      <View style={s.updatingBadge}>
                        <ActivityIndicator size="small" color="#933D1E" style={{ transform: [{ scale: 0.7 }] }} />
                        <Text style={s.updatingBadgeText}>Updating fields…</Text>
                      </View>
                    ) : justUpdated ? (
                      <View style={s.updatedBadge}>
                        <Text style={s.updatedBadgeText}>Updated</Text>
                      </View>
                    ) : null}
                    {canRefine && (
                      <Pressable
                        onPress={() => void refineDetails({ transcript: lastTranscriptRef.current, notes: craft.notes })}
                        style={s.refineBtn}
                      >
                        <Ionicons name="sparkles" size={12} color="#933D1E" />
                        <Text style={s.refineBtnText}>Refine & fill</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
                <TextInput
                  multiline
                  numberOfLines={3}
                  editable={!busy}
                  value={craft.notes}
                  onChangeText={(text) => updateCraftState({ notes: text })}
                  placeholder="Speak or type naturally — e.g. plastic tho flower basket chesa, material 100, labour 200."
                  placeholderTextColor="#9A8C80"
                  style={[s.input, s.textarea]}
                  textAlignVertical="top"
                />
              </View>

              {/* Name & Materials */}
              <View style={s.twoCol}>
                <View style={s.col}>
                  <Text style={s.label}>{tr("Product name", "వస్తువు పేరు")}</Text>
                  <TextInput
                    editable={!busy}
                    value={craft.name}
                    maxLength={255}
                    onChangeText={(text) => updateCraftState({ name: text })}
                    placeholder="e.g. Dupatta"
                    placeholderTextColor="#9A8C80"
                    style={s.input}
                  />
                </View>
                <View style={s.col}>
                  <Text style={s.label}>{tr("Materials", "మెటీరియల్స్")}</Text>
                  <TextInput
                    editable={!busy}
                    value={craft.materials}
                    maxLength={500}
                    onChangeText={(text) => updateCraftState({ materials: text })}
                    placeholder="e.g. Silk, dyes"
                    placeholderTextColor="#9A8C80"
                    style={s.input}
                  />
                </View>
              </View>

              {/* Costs card */}
              <View style={s.costsCard}>
                <View style={s.costsHeader}>
                  <Text style={s.costsTitle}>
                    {tr("Costs (₹) — auto-filled from voice", "ఖర్చులు (₹) — వాయిస్ నుండి ఆటో-ఫిల్")}
                  </Text>
                  {totalCost > 0 && (
                    <Text style={s.costsTotal}>
                      Total ₹{totalCost} · Min fair ₹{Math.round(totalCost * 1.2)}
                    </Text>
                  )}
                </View>
                <View style={s.costsGrid}>
                  {COST_FIELDS.map(([key, label]) => (
                    <View key={key} style={s.costItem}>
                      <Text style={s.costLabel}>{label}</Text>
                      <TextInput
                        editable={!busy}
                        keyboardType="numeric"
                        value={costs[key]}
                        placeholder="0"
                        placeholderTextColor="#9A8C80"
                        onChangeText={(text) => {
                          const clean = text.replace(/[^0-9.]/g, "");
                          updateCostsState({ [key]: clean });
                        }}
                        style={s.costInput}
                      />
                    </View>
                  ))}
                </View>
              </View>

              <Text style={s.footerHint}>
                {refining
                  ? tr("Refining your spoken details into clean fields…", "మీ వివరాలను ఫీల్డ్స్‌లో నింపుతున్నా…")
                  : phase !== "idle"
                  ? tr("End the conversation to auto-refine and edit your details.", "వివరాలను సరిచూడటానికి సంభాషణ ముగించండి.")
                  : tr("Review or edit your details before generating your draft.", "డ్రాఫ్ట్ తయారు చేసే ముందు వివరాలను సరిచూడండి.")}
              </Text>
            </ScrollView>
          )}

          {/* Footer bar on Step 2 */}
          {!showPhotoStep && (
            <View style={s.footer}>
              <Pressable
                onPress={() => {
                  if (phaseRef.current !== "idle") stopLive("back_photo", false);
                  setSkipPhoto(false);
                }}
                style={s.backPhotoBtn}
              >
                <Text style={s.backPhotoText}>← {tr("Photo", "ఫోటో")}</Text>
              </Pressable>
              <View style={s.footerRight}>
                <Pressable disabled={busy} onPress={handleEditCosts} style={[s.editCostsBtn, busy && s.disabled]}>
                  <Text style={s.editCostsText}>{tr("Edit costs", "ఖర్చులు")}</Text>
                </Pressable>
                <Pressable disabled={busy} onPress={handleGenerate} style={[s.primaryBtn, s.generateBtn, busy && s.disabled]}>
                  <Text style={s.primaryBtnText}>{tr("Generate draft", "డ్రాఫ్ట్ తయారు")}</Text>
                  <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>
          )}
        </KeyboardAvoidingView>

        {/* Language Picker Modal */}
        <Modal visible={langMenuOpen} transparent animationType="fade" onRequestClose={() => setLangMenuOpen(false)}>
          <Pressable style={s.langOverlay} onPress={() => setLangMenuOpen(false)}>
            <View style={s.langSheet}>
              <Text style={s.langSheetTitle}>{tr("Choose language", "భాషను ఎంచుకోండి")}</Text>
              {Object.entries(LIVE_LANGUAGES).map(([code, label]) => (
                <Pressable
                  key={code}
                  onPress={() => {
                    setLanguage(code);
                    setLangMenuOpen(false);
                  }}
                  style={[s.langOption, language === code && s.langOptionActive]}
                >
                  <Text style={[s.langOptionText, language === code && s.langOptionTextActive]}>{label}</Text>
                  {language === code && <Ionicons name="checkmark" size={18} color="#933D1E" />}
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#FBF8F3" },
  flex: { flex: 1 },
  hiddenBridge: { position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" },
  disabled: { opacity: 0.6 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#EADFCF",
    backgroundColor: "#FFFFFF",
  },
  headerTitle: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerText: { fontSize: 18, fontWeight: "800", color: "#2A1E17" },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  langBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#EADFCF",
    backgroundColor: "#FAF7F2",
  },
  langBtnText: { fontSize: 12, fontWeight: "700", color: "#2A1E17" },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#EADFCF",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FAF7F2",
  },
  photoStep: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  photoIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: "#F8EADC",
    borderWidth: 1,
    borderColor: "#E5D5C5",
    alignItems: "center",
    justifyContent: "center",
  },
  stepEyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase", color: "#933D1E" },
  photoStepTitle: { fontSize: 20, fontWeight: "800", color: "#2A1E17", textAlign: "center" },
  photoStepSub: { fontSize: 13, lineHeight: 20, color: "#6B5B51", textAlign: "center", maxWidth: 320, marginBottom: 6 },
  fullBtn: { width: "100%", maxWidth: 320 },
  linkBtn: { paddingVertical: 6, paddingHorizontal: 12 },
  linkUnderline: { fontSize: 13, fontWeight: "700", color: "#6B5B51", textDecorationLine: "underline" },
  subtleLink: { fontSize: 12, fontWeight: "600", color: "#8C7B6E" },
  body: { padding: 14, gap: 12, paddingBottom: 24 },
  photoStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#EADFCF",
  },
  thumb: { width: 52, height: 52, borderRadius: 12 },
  thumbPlaceholder: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: "#F8EADC",
    alignItems: "center",
    justifyContent: "center",
  },
  photoStripInfo: { flex: 1 },
  photoStripTitle: { fontSize: 13, fontWeight: "700", color: "#2A1E17" },
  photoStripSub: { fontSize: 11, color: "#6B5B51", marginTop: 2 },
  changePhotoBtn: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#DCCDBD",
    backgroundColor: "#FAF7F2",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  changePhotoText: { fontSize: 11, fontWeight: "700", color: "#933D1E" },
  liveCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E5D5C5",
    backgroundColor: "#FFF9F2",
    padding: 14,
    gap: 10,
  },
  liveHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  statusText: { fontSize: 14, fontWeight: "700", color: "#773318" },
  statusLive: { color: "#047857" },
  captionBox: { paddingVertical: 4, minHeight: 44, justifyContent: "center" },
  guidanceText: { fontSize: 13, lineHeight: 19, color: "#58483B", textAlign: "center" },
  captionText: { fontSize: 14, lineHeight: 20, color: "#2A1E17", textAlign: "center" },
  captionSpeaker: { fontWeight: "800", color: "#933D1E" },
  liveControls: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    backgroundColor: "#933D1E",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DCCDBD",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  secondaryBtnText: { color: "#933D1E", fontSize: 14, fontWeight: "700" },
  secondaryBtnDark: { color: "#2A1E17", fontSize: 14, fontWeight: "700" },
  endBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    backgroundColor: "#991B1B",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  privacyHint: { fontSize: 11, lineHeight: 16, color: "#6B5B51", textAlign: "center" },
  errorText: { fontSize: 13, lineHeight: 18, color: "#7F1D1D", textAlign: "center", fontWeight: "600" },
  fieldBlock: { gap: 4 },
  labelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  label: { fontSize: 12, fontWeight: "700", color: "#58483B" },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  updatingBadge: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 8,
    backgroundColor: "#F8EADC",
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  updatingBadgeText: { fontSize: 11, fontWeight: "600", color: "#933D1E" },
  updatedBadge: {
    borderRadius: 8,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  updatedBadgeText: { fontSize: 11, fontWeight: "600", color: "#065F46" },
  refineBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#DCCDBD",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  refineBtnText: { fontSize: 11, fontWeight: "700", color: "#933D1E" },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DCCDBD",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#1C1917",
    marginTop: 4,
  },
  textarea: { minHeight: 82 },
  twoCol: { flexDirection: "row", gap: 10 },
  col: { flex: 1 },
  costsCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#EADFCF",
    backgroundColor: "#FFFFFF",
    padding: 12,
    gap: 8,
  },
  costsHeader: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 4 },
  costsTitle: { fontSize: 12, fontWeight: "700", color: "#2A1E17" },
  costsTotal: { fontSize: 11, fontWeight: "700", color: "#047857" },
  costsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  costItem: { width: "48%" },
  costLabel: { fontSize: 11, fontWeight: "600", color: "#6B5B51" },
  costInput: {
    marginTop: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#DCCDBD",
    backgroundColor: "#FAF7F2",
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: "600",
    color: "#1C1917",
  },
  footerHint: { fontSize: 12, color: "#6B5B51" },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#EADFCF",
    backgroundColor: "#FFFFFF",
    gap: 8,
  },
  backPhotoBtn: { paddingVertical: 8, paddingHorizontal: 4 },
  backPhotoText: { fontSize: 12, fontWeight: "700", color: "#6B5B51" },
  footerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  editCostsBtn: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DCCDBD",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  editCostsText: { fontSize: 12, fontWeight: "700", color: "#58483B" },
  generateBtn: { paddingHorizontal: 14, paddingVertical: 11 },
  langOverlay: {
    flex: 1,
    backgroundColor: "rgba(42, 30, 23, 0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  langSheet: {
    width: "100%",
    maxWidth: 320,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    padding: 16,
    gap: 4,
  },
  langSheetTitle: { fontSize: 15, fontWeight: "800", color: "#2A1E17", marginBottom: 6 },
  langOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
  },
  langOptionActive: { backgroundColor: "#F8EADC" },
  langOptionText: { fontSize: 14, fontWeight: "600", color: "#2A1E17" },
  langOptionTextActive: { color: "#933D1E", fontWeight: "700" },
});
