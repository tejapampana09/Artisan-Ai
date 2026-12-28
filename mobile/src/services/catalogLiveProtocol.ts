// Pure Gemini Live protocol helpers and hidden WebView WebRTC bridge for mobile APK.
// Mirrors frontend/src/services/catalogLive.js without placing auth tokens in the WebView.

export const LIVE_LANGUAGES: Record<string, string> = {
  te: "తెలుగు (Telugu)",
  hi: "हिन्दी (Hindi)",
  en: "English",
  ta: "தமிழ் (Tamil)",
  bn: "বাংলা (Bengali)",
};

export type LiveTranscriptTurn = {
  role: "user" | "model";
  text: string;
};

export type LiveCraft = {
  name: string;
  materials: string;
  notes: string;
};

export type LiveCosts = {
  material: string;
  labour: string;
  packaging: string;
  other: string;
  selling_price: string;
};

export type LiveEventCallbacks = {
  onWords: (words: string) => void;
  onCaption: (source: string, text: string) => void;
  onFacts: (patch: Partial<LiveCraft>) => void;
  onCosts?: (patch: Partial<LiveCosts>) => void;
  onTurn?: (conversation: LiveTranscriptTurn[], source: "user" | "model", text: string) => void;
  onComplete?: () => void;
  getState?: () => { craft: LiveCraft; costs: LiveCosts };
  send: (message: Record<string, unknown>) => void;
  fail: (detail: string) => void;
};

const COST_FIELD_MAP: Record<string, keyof LiveCosts> = {
  material_cost: "material",
  labour_cost: "labour",
  packaging_cost: "packaging",
  other_cost: "other",
  selling_price: "selling_price",
};

export function parseLiveAmount(value: unknown): string | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? String(Math.round(value * 100) / 100) : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const direct = trimmed.replace(/[₹,\s]/g, "");
    const match = /^(?:rs\.?|inr)?(\d+(?:\.\d+)?)(?:\/-|rupees?|rs\.?|inr)?$/i.exec(direct);
    if (!match) return null;
    const num = Number(match[1]);
    return Number.isFinite(num) && num >= 0 ? String(Math.round(num * 100) / 100) : null;
  }
  return null;
}

export function normalizeLiveSource(raw: unknown, isInput = false): string {
  if (isInput) return "user";
  const s = String(raw || "").trim().toLowerCase();
  if (s === "user" || s === "artisan" || s === "human") return "user";
  if (s === "model" || s === "assistant" || s === "gemini") return "model";
  return s;
}

export function createLiveEventParser(cb: LiveEventCallbacks) {
  const turns = new Map<string, { source: string; final: string; interim: string }>();
  const conversation: LiveTranscriptTurn[] = [];
  let pendingComplete = false;

  function finish(id: string) {
    const turn = turns.get(id);
    turns.delete(id);
    const text = (turn?.final || turn?.interim || "").trim();
    if (!text) return;
    if (turn?.source === "user" || turn?.source === "model") {
      conversation.push({ role: turn.source, text: text.slice(0, 4000) });
      if (conversation.length > 120) conversation.shift();
    }
    if (turn?.source === "user") cb.onWords(text);
    if (turn?.source === "user" || turn?.source === "model") {
      cb.onTurn?.(conversation.slice(), turn.source, text);
    }
  }

  function receiveEvent(event: Record<string, any>) {
    if (!event || typeof event !== "object") return;
    const type = String(event.event_type || event.type || "");
    const id = typeof event.transcript_id === "string" ? event.transcript_id : "";

    if (type === "output.transcript.start" || type === "input.transcript.start") {
      const isInput = type === "input.transcript.start";
      const source = normalizeLiveSource(event.source, isInput);
      const key = id || (source ? `src:${source}` : isInput ? "input" : "output");
      turns.set(key, { source, final: "", interim: "" });
    } else if (type === "output.transcript.delta" || type === "input.transcript.delta") {
      const isInput = type === "input.transcript.delta";
      const rawSource = normalizeLiveSource(event.source, isInput);
      const key = id || (rawSource ? `src:${rawSource}` : isInput ? "input" : "output");
      let turn = turns.get(key);
      if (!turn && (isInput || rawSource)) {
        turn = { source: rawSource, final: "", interim: "" };
        turns.set(key, turn);
      }
      const chunk =
        typeof event.text === "string"
          ? event.text
          : typeof event.delta === "string"
          ? event.delta
          : typeof event.transcript === "string"
          ? event.transcript
          : "";
      if (!turn || !chunk) return;
      if (event.transcription_type === "interim") turn.interim = chunk;
      else {
        turn.final += chunk;
        turn.interim = "";
      }
      cb.onCaption(turn.source, turn.final + turn.interim);
    } else if (type === "output.transcript.stop" || type === "input.transcript.stop") {
      const isInput = type === "input.transcript.stop";
      const rawSource = normalizeLiveSource(event.source, isInput);
      const key = id || (rawSource ? `src:${rawSource}` : isInput ? "input" : "output");
      if (turns.has(key)) finish(key);
      else if (!id && !event.source && !isInput) {
        for (const openKey of Array.from(turns.keys())) finish(openKey);
      }
    } else if (type === "output.interrupted") {
      cb.onCaption("user", "");
    } else if (type === "function_call" || type === "output.function_call") {
      const fc =
        event.function_call && typeof event.function_call === "object"
          ? event.function_call
          : event;
      const fnName = String(fc.name || "");
      const callId = fc.call_id ?? fc.id;

      if (fnName === "finish_interview") {
        cb.send({
          event_type: "function_result",
          name: fnName,
          call_id: callId,
          is_error: false,
          result: { generating_draft: true },
        });
        pendingComplete = true;
        return;
      }

      const patch: Partial<LiveCraft> = {};
      const costPatch: Partial<LiveCosts> = {};
      let args: any = fc.arguments ?? fc.args ?? fc.input ?? fc.parameters;
      if (typeof args === "string") {
        try {
          args = JSON.parse(args);
        } catch {
          args = null;
        }
      }
      if (fnName === "update_craft" && args && typeof args === "object") {
        if (typeof args.product_name === "string" && args.product_name.trim()) {
          patch.name = args.product_name.trim().slice(0, 255);
        }
        if (typeof args.craft_details === "string" && args.craft_details.trim()) {
          patch.notes = args.craft_details.trim().slice(0, 2000);
        }
        const rawMaterials =
          typeof args.materials === "string"
            ? args.materials.split(",")
            : Array.isArray(args.materials)
            ? args.materials
            : null;
        if (rawMaterials) {
          const clean = rawMaterials
            .filter((x: unknown): x is string => typeof x === "string")
            .map((x: string) => x.trim())
            .filter(Boolean);
          if (clean.length > 0) patch.materials = clean.join(", ").slice(0, 500);
        }
        for (const [toolKey, stateKey] of Object.entries(COST_FIELD_MAP)) {
          if (Object.prototype.hasOwnProperty.call(args, toolKey)) {
            const parsed = parseLiveAmount(args[toolKey]);
            if (parsed !== null) costPatch[stateKey] = parsed;
          }
        }
      }

      const hasFacts = Object.keys(patch).length > 0;
      const hasCosts = Object.keys(costPatch).length > 0;
      const updated = hasFacts || hasCosts;
      if (hasFacts) cb.onFacts(patch);
      if (hasCosts) cb.onCosts?.(costPatch);
      const snapshot = updated ? cb.getState?.() : null;
      const savedFields = [...Object.keys(patch), ...Object.keys(costPatch)];
      const resultPayload = updated
        ? {
            updated: true,
            saved_fields: savedFields,
            ...(snapshot?.craft ? { current_craft: snapshot.craft } : {}),
            ...(snapshot?.costs ? { current_costs: snapshot.costs } : {}),
          }
        : {
            updated: false,
            error:
              fnName !== "update_craft"
                ? "Unknown tool."
                : "No valid craft details or non-negative numeric rupee costs found.",
          };
      cb.send({
        event_type: "function_result",
        name: fnName,
        call_id: callId,
        is_error: !updated,
        result: resultPayload,
      });
    } else if (
      [
        "error",
        "interaction.completed",
        "interaction.cancelled",
        "interaction.canceled",
        "interaction.requires_reconnection",
      ].includes(type) ||
      (type === "interaction.status_update" &&
        ["failed", "cancelled", "canceled", "completed"].includes(String(event.status || "")))
    ) {
      cb.fail(type === "interaction.status_update" ? `${type}:${event.status}` : type);
    }
  }

  return {
    receive(frame: unknown) {
      pendingComplete = false;
      const list = Array.isArray(frame)
        ? frame
        : frame && typeof frame === "object" && Array.isArray((frame as any).events)
        ? (frame as any).events
        : [frame];
      for (const item of list) {
        if (item && typeof item === "object") receiveEvent(item as Record<string, any>);
      }
      if (pendingComplete) {
        pendingComplete = false;
        cb.onComplete?.();
      }
    },
    flush() {
      for (const id of Array.from(turns.keys())) finish(id);
    },
    getConversation(): LiveTranscriptTurn[] {
      return conversation.slice();
    },
  };
}

export function explainLiveFailure(err?: { name?: string; status?: number; message?: string; code?: string } | null): string {
  if (err?.code === "permission_blocked") {
    return "Microphone access is blocked. Open phone Settings to allow it.";
  }
  if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
    return "Allow microphone access in your phone settings and try again.";
  }
  if (err?.name === "NotFoundError") {
    return "No microphone found on this device. You can use Speak or type below.";
  }
  if (err?.name === "NotReadableError") {
    return "The microphone is busy right now. Close other audio apps or use Speak below.";
  }
  if (err?.code === "bridge_timeout") {
    return "Voice engine took too long to load. Tap Retry or use Speak below.";
  }
  if (err?.status === 401 || err?.status === 403) {
    return "Please sign in to your artisan account to use Gemini Live.";
  }
  if (err?.status === 429) {
    return "Too many voice sessions right now. Try again in a minute.";
  }
  if (err?.status === 503) {
    return "Gemini Live is unavailable on the server. You can use Speak or type below.";
  }
  return "Voice connection ended. Your notes are safe — tap Retry or use Speak below.";
}

export function serializeBridgeMessage(msg: Record<string, unknown>): string {
  const json = JSON.stringify(msg)
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `window.__artisanLive && window.__artisanLive(${json}); true;`;
}

export function chunkBase64(data: string, chunkSize = 10000): string[] {
  if (!data) return [];
  const out: string[] = [];
  for (let i = 0; i < data.length; i += chunkSize) {
    out.push(data.slice(i, i + chunkSize));
  }
  return out;
}

// Self-contained Chromium WebRTC page loaded at https://localhost inside the hidden WebView.
// Never receives API keys or auth tokens; React Native handles all authenticated HTTP requests.
export const LIVE_WEBRTC_HTML = `<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:transparent;">
<audio id="a" autoplay playsinline></audio>
<script>
(function() {
  var audio = document.getElementById('a');
  var mic = null, peer = null, activeChannel = null, timer = null, disconnectTimer = null;
  var channels = new Set();
  var gen = 0, stopped = true, greeted = false, readyToGreet = false;
  var pendingPicture = '', pictureChunks = [];
  var pendingCraft = { name: '', materials: '', notes: '' };

  function post(msg) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(msg));
      }
    } catch (e) {}
  }

  function dataAsText(data) {
    if (typeof data === 'string') return data;
    if (data instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(data));
    if (ArrayBuffer.isView(data)) {
      return new TextDecoder().decode(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    }
    return null;
  }

  function getOpenChannel() {
    if (activeChannel && channels.has(activeChannel) && activeChannel.readyState === 'open') {
      return activeChannel;
    }
    var found = null;
    channels.forEach(function(ch) {
      if (!found && ch.readyState === 'open') found = ch;
    });
    return found;
  }

  function sendJson(obj) {
    var target = getOpenChannel();
    if (!target) throw new Error('DataChannel not open');
    target.send(JSON.stringify(obj));
  }

  function clearDisconnectTimer() {
    if (disconnectTimer) {
      clearTimeout(disconnectTimer);
      disconnectTimer = null;
    }
  }

  function cleanup(notifyReason, endCause) {
    if (stopped) return;
    stopped = true;
    gen++;
    clearTimeout(timer);
    timer = null;
    clearDisconnectTimer();
    try {
      if (getOpenChannel()) sendJson({ event_type: 'interaction.complete' });
    } catch (e) {}
    if (mic) {
      try { mic.getTracks().forEach(function(t) { t.stop(); }); } catch (e) {}
      mic = null;
    }
    channels.forEach(function(ch) {
      try { ch.close(); } catch (e) {}
    });
    channels.clear();
    activeChannel = null;
    if (peer) {
      try { peer.close(); } catch (e) {}
      peer = null;
    }
    try { audio.pause(); audio.srcObject = null; } catch (e) {}
    if (notifyReason !== null) {
      post({ type: 'ENDED', reason: notifyReason || '', endCause: endCause || 'stopped' });
    }
  }

  function requestMicStream() {
    return navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    }).catch(function(err) {
      var name = (err && err.name) || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'NotFoundError') {
        throw err;
      }
      // Some Android WebView builds reject explicit audio constraints with OverconstrainedError/NotReadableError.
      return navigator.mediaDevices.getUserMedia({ audio: true });
    });
  }

  function tryGreet(myGen) {
    if (stopped || myGen !== gen || greeted || !readyToGreet) return;
    var open = getOpenChannel();
    if (!open) return;
    greeted = true;
    clearTimeout(timer);
    try {
      if (pendingPicture) {
        var frameMsg = JSON.stringify({ event_type: 'input.video.append', mime_type: 'image/jpeg', data: pendingPicture });
        var maxSize = (peer && peer.sctp && peer.sctp.maxMessageSize > 0) ? peer.sctp.maxMessageSize : 65536;
        if (new TextEncoder().encode(frameMsg).byteLength <= maxSize) {
          open.send(frameMsg);
        }
      }
      var safeNotes = String((pendingCraft && pendingCraft.notes) || '').slice(-4000);
      var context = JSON.stringify({
        name: String((pendingCraft && pendingCraft.name) || ''),
        materials: String((pendingCraft && pendingCraft.materials) || ''),
        notes: safeNotes
      });
      sendJson({
        event_type: 'input',
        content: [{ type: 'text', text: 'Begin the craft conversation now. Here are the existing draft fields for context only. ' + context }]
      });
      post({ type: 'READY' });
    } catch (e) {
      cleanup('error', 'dc_open_send_failed');
    }
  }

  function attachDataChannel(ch, myGen) {
    if (!ch || channels.has(ch)) return;
    channels.add(ch);
    ch.binaryType = 'arraybuffer';
    if (!activeChannel || activeChannel.readyState !== 'open') activeChannel = ch;
    var onOpen = function() {
      if (stopped || myGen !== gen) return;
      activeChannel = ch;
      tryGreet(myGen);
    };
    ch.onopen = onOpen;
    ch.onmessage = function(evt) {
      if (stopped || myGen !== gen) return;
      var text = dataAsText(evt.data);
      if (text === null) {
        cleanup('error', 'bad_binary');
        return;
      }
      try {
        var frame = JSON.parse(text);
        post({ type: 'FRAME', frame: frame });
      } catch (e) {
        cleanup('error', 'bad_json');
      }
    };
    ch.onerror = function() {
      if (stopped || myGen !== gen) return;
      if (!getOpenChannel()) cleanup('error', 'dc_error');
    };
    ch.onclose = function() {
      channels.delete(ch);
      if (stopped || myGen !== gen) return;
      var fallback = getOpenChannel();
      if (fallback) {
        activeChannel = fallback;
        return;
      }
      cleanup('error', 'dc_close');
    };
    if (ch.readyState === 'open') onOpen();
  }

  function start(msg) {
    cleanup(null, 'restart');
    stopped = false;
    greeted = false;
    readyToGreet = false;
    if (msg && msg.craft) pendingCraft = msg.craft;
    if (msg && typeof msg.picture === 'string') {
      pendingPicture = msg.picture;
    } else {
      pendingPicture = pictureChunks.join('');
    }
    pictureChunks = [];
    var myGen = ++gen;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.RTCPeerConnection) {
      cleanup('unavailable', 'webrtc_missing');
      return;
    }

    requestMicStream().then(function(stream) {
      if (stopped || myGen !== gen) {
        stream.getTracks().forEach(function(t) { t.stop(); });
        return;
      }
      mic = stream;
      timer = setTimeout(function() {
        if (myGen === gen && !stopped) cleanup('timeout', 'connect_timeout');
      }, 30000);
      var track = mic.getAudioTracks()[0];
      if (!track) throw Object.assign(new Error('No audio track'), { name: 'NotFoundError' });
      track.onended = function() {
        if (myGen === gen && !stopped) cleanup('mic_ended', 'mic_ended');
      };

      peer = new RTCPeerConnection();
      peer.addTrack(track, mic);
      try { peer.addTransceiver('video', { direction: 'recvonly' }); } catch (e) {}
      peer.ontrack = function(event) {
        if (stopped || myGen !== gen || event.track.kind !== 'audio') return;
        audio.srcObject = new MediaStream([event.track]);
        audio.muted = false;
        audio.volume = 1;
        var p = audio.play();
        if (p && p.catch) {
          p.catch(function() {
            if (!stopped && myGen === gen) post({ type: 'PLAYBACK_BLOCKED' });
          });
        }
      };
      peer.onconnectionstatechange = function() {
        if (stopped || myGen !== gen || !peer) return;
        var state = peer.connectionState;
        if (state === 'connected') {
          clearDisconnectTimer();
        } else if (state === 'disconnected') {
          // Give mobile networks 4s to recover from brief Wi-Fi/cellular blips.
          if (!disconnectTimer) {
            disconnectTimer = setTimeout(function() {
              disconnectTimer = null;
              if (!stopped && myGen === gen && peer && peer.connectionState === 'disconnected') {
                cleanup('error', 'pc_disconnected');
              }
            }, 4000);
          }
        } else if (state === 'failed' || state === 'closed') {
          cleanup('error', 'pc_' + state);
        }
      };
      peer.addEventListener('datachannel', function(event) {
        if (stopped || myGen !== gen) return;
        var incoming = event && event.channel;
        if (!incoming) return;
        var label = incoming.label == null ? '' : incoming.label;
        if (label !== '' && label !== 'events') return;
        attachDataChannel(incoming, myGen);
      });

      var outgoing = peer.createDataChannel('events');
      attachDataChannel(outgoing, myGen);

      return peer.createOffer().then(function(offer) {
        if (stopped || myGen !== gen) return;
        return peer.setLocalDescription(offer);
      }).then(function() {
        if (stopped || myGen !== gen || !peer || !peer.localDescription) return;
        readyToGreet = true;
        post({ type: 'OFFER', sdp: peer.localDescription.sdp, gen: myGen });
      });
    }).catch(function(err) {
      if (stopped || myGen !== gen) return;
      post({ type: 'ERROR', name: (err && err.name) || 'Error', message: (err && err.message) || '' });
      cleanup(null, 'connect_error');
    });
  }

  window.__artisanLive = function(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'INIT') {
      pictureChunks = [];
      pendingPicture = '';
      pendingCraft = msg.craft || { name: '', materials: '', notes: '' };
    } else if (msg.type === 'PIC_CHUNK') {
      if (typeof msg.chunk === 'string') pictureChunks.push(msg.chunk);
    } else if (msg.type === 'START') {
      start(msg);
    } else if (msg.type === 'ANSWER') {
      if (stopped || !peer || (msg.gen && msg.gen !== gen)) return;
      peer.setRemoteDescription({ type: 'answer', sdp: msg.sdp }).then(function() {
        tryGreet(gen);
      }).catch(function() {
        cleanup('error', 'bad_answer');
      });
    } else if (msg.type === 'SEND') {
      if (stopped) return;
      try { sendJson(msg.message); } catch (e) {}
    } else if (msg.type === 'MUTE') {
      if (mic) mic.getAudioTracks().forEach(function(t) { t.enabled = !msg.muted; });
    } else if (msg.type === 'RESUME_AUDIO') {
      try {
        audio.muted = false;
        audio.volume = 1;
        var rp = audio.play();
        if (rp && rp.catch) rp.catch(function() {});
      } catch (e) {}
    } else if (msg.type === 'STOP') {
      pictureChunks = [];
      cleanup('', msg.cause || 'user_stop');
    }
  };

  post({ type: 'BRIDGE_READY' });
})();
</script>
</body>
</html>`;
