import { studioRequest } from '../api/client.js';

export const languages = {
  te: 'తెలుగు (Telugu)', hi: 'हिन्दी (Hindi)', en: 'English',
  ta: 'தமிழ் (Tamil)', bn: 'বাংলা (Bengali)',
};

export const emptyCraft = { name: '', materials: '', notes: '' };

export function requestSession(language) {
  return studioRequest('/ai/live-session', {
    method: 'POST', body: JSON.stringify({ language }), retries: 0, timeoutMs: 22000,
  });
}

export function extractLiveDraft({ language, transcript = [], notes = '', craft = null, costs = null }) {
  return studioRequest('/ai/extract-live-draft', {
    method: 'POST',
    body: JSON.stringify({
      language,
      transcript,
      notes,
      existing_craft: craft,
      existing_costs: costs,
    }),
    retries: 0,
    timeoutMs: 25000,
  });
}

export function catalogFacts(craft, category) {
  const { name, materials, notes } = craft;
  const description = notes.trim() || [name.trim(), materials.trim()].filter(Boolean).join('\n');
  return {
    voice_description: description,
    artisan_facts: description ? {
      product_name: name.trim(),
      craft_type: category || '',
      materials: materials.split(',').map(item => item.trim()).filter(Boolean),
      special_characteristics: notes.trim(),
    } : null,
  };
}

const COST_FIELD_MAP = {
  material_cost: 'material',
  labour_cost: 'labour',
  packaging_cost: 'packaging',
  other_cost: 'other',
  selling_price: 'selling_price',
};

function parseAmount(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? String(Math.round(value * 100) / 100) : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const direct = trimmed.replace(/[₹,\s]/g, '');
    const match = /^(?:rs\.?|inr)?(\d+(?:\.\d+)?)(?:\/-|rupees?|rs\.?|inr)?$/i.exec(direct);
    if (!match) return null;
    const num = Number(match[1]);
    return Number.isFinite(num) && num >= 0 ? String(Math.round(num * 100) / 100) : null;
  }
  return null;
}

// Gemini emits separate transcripts. Only the artisan's words belong in live notes,
// while the full Q&A conversation is kept for live/post-call structured extraction.
export function liveEvents({ onWords, onCaption, onFacts, onCosts, onTurn, onComplete, getState, send, fail }) {
  const turns = new Map();
  const conversation = [];
  let pendingComplete = false;
  function finish(id) {
    const turn = turns.get(id);
    turns.delete(id);
    const text = (turn?.final || turn?.interim || '').trim();
    if (!text) return;
    if (turn?.source === 'user' || turn?.source === 'model') {
      conversation.push({ role: turn.source, text: text.slice(0, 4000) });
      if (conversation.length > 120) conversation.shift();
    }
    if (turn?.source === 'user') onWords(text);
    if (turn?.source === 'user' || turn?.source === 'model') {
      onTurn?.(conversation.slice(), turn.source, text);
    }
  }
  function receive(event) {
    const { event_type: type, transcript_id: id } = event;
    if (type === 'output.transcript.start' || type === 'input.transcript.start') {
      const source = type === 'input.transcript.start' ? 'user' : event.source;
      turns.set(id || (source === 'user' ? 'input' : 'output'), { source, final: '', interim: '' });
    } else if (type === 'output.transcript.delta' || type === 'input.transcript.delta') {
      const key = id || (type === 'input.transcript.delta' ? 'input' : 'output');
      let turn = turns.get(key);
      if (!turn && (type === 'input.transcript.delta' || event.source)) {
        turn = { source: type === 'input.transcript.delta' ? 'user' : event.source, final: '', interim: '' };
        turns.set(key, turn);
      }
      if (!turn || !event.text) return;
      if (event.transcription_type === 'interim') turn.interim = event.text;
      else {
        turn.final += event.text;
        turn.interim = '';
      }
      onCaption(turn.source, turn.final + turn.interim);
    } else if (type === 'output.transcript.stop' || type === 'input.transcript.stop') {
      finish(id || (type === 'input.transcript.stop' ? 'input' : 'output'));
    } else if (type === 'output.interrupted') {
      onCaption('user', '');
    } else if (type === 'function_call' || type === 'output.function_call') {
      if (event.name === 'finish_interview') {
        if (typeof console !== 'undefined' && console.debug) {
          console.debug('[CatalogLive] tool_call', event.name, { call_id: event.call_id });
        }
        send({ event_type: 'function_result', name: event.name, call_id: event.call_id,
          is_error: false, result: { generating_draft: true } });
        pendingComplete = true;
        return;
      }
      const patch = {};
      const costPatch = {};
      let args = event.arguments ?? event.args;
      if (typeof args === 'string') {
        try { args = JSON.parse(args); } catch { args = null; }
      }
      if (typeof console !== 'undefined' && console.debug) {
        console.debug('[CatalogLive] tool_call', event.name, {
          call_id: event.call_id,
          keys: args && typeof args === 'object' ? Object.keys(args) : [],
        });
      }
      if (event.name === 'update_craft' && args && typeof args === 'object') {
        if (typeof args.product_name === 'string' && args.product_name.trim()) {
          patch.name = args.product_name.trim().slice(0, 255);
        }
        if (typeof args.craft_details === 'string' && args.craft_details.trim()) {
          patch.notes = args.craft_details.trim().slice(0, 2000);
        }
        const rawMaterials = typeof args.materials === 'string'
          ? args.materials.split(',')
          : Array.isArray(args.materials) ? args.materials : null;
        if (rawMaterials) {
          const clean = rawMaterials
            .filter(x => typeof x === 'string')
            .map(x => x.trim())
            .filter(Boolean);
          if (clean.length > 0) patch.materials = clean.join(', ').slice(0, 500);
        }
        for (const [toolKey, stateKey] of Object.entries(COST_FIELD_MAP)) {
          if (Object.hasOwn(args, toolKey)) {
            const parsed = parseAmount(args[toolKey]);
            if (parsed !== null) costPatch[stateKey] = parsed;
          }
        }
      }
      const hasFacts = Object.keys(patch).length > 0;
      const hasCosts = Object.keys(costPatch).length > 0;
      const updated = hasFacts || hasCosts;
      if (hasFacts) onFacts(patch);
      if (hasCosts) onCosts?.(costPatch);
      const snapshot = updated ? getState?.() : null;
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
            error: event.name !== 'update_craft'
              ? 'Unknown tool.'
              : 'No valid craft details or non-negative numeric rupee costs found.',
          };
      send({ event_type: 'function_result', name: event.name, call_id: event.call_id,
        is_error: !updated, result: resultPayload });
    } else if (['error', 'interaction.completed', 'interaction.cancelled', 'interaction.requires_reconnection'].includes(type)
      || (type === 'interaction.status_update' && ['failed', 'cancelled', 'completed'].includes(event.status))) {
      fail();
    }
  }
  return {
    receive(frame) {
      pendingComplete = false;
      for (const event of frame.events || [frame]) receive(event);
      if (pendingComplete) {
        pendingComplete = false;
        onComplete?.();
      }
    },
    flush() {
      for (const id of turns.keys()) finish(id);
    },
    getConversation() {
      return conversation.slice();
    },
  };
}

// Send at most one small still image, never start a camera or fetch an arbitrary URL.
async function craftFrame(photo) {
  if (!photo?.startsWith('data:image/jpeg;base64,')) return '';
  const image = new Image();
  image.src = photo;
  try {
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 420 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.72, 0.45, 0.25]) {
      const data = canvas.toDataURL('image/jpeg', quality).split(',')[1];
      if (data.length < 60000) return data;
    }
  } catch { /* An unreadable picture should not block voice. */ }
  return '';
}

function explainFailure(err) {
  if (err?.name === 'NotAllowedError') return 'Allow microphone access in your browser settings and try again.';
  if (err?.name === 'NotFoundError') return 'No microphone found. Connect a microphone or type below.';
  if (err?.name === 'NotReadableError') return 'The microphone is busy. Close other calls and try again.';
  if ([401, 403].includes(err?.status)) return 'Sign in to your artisan account to use voice.';
  if (err?.status === 429) return 'Too many voice sessions. Try again in a minute.';
  if (err?.status === 503) return 'Gemini Live is unavailable on this server. You can type below.';
  return 'The voice connection ended. Your notes are still here. Try again or type below.';
}

// Return controls synchronously so a close during permission or signaling is safe.
export function startLive({ language, craft, photo, getSession, audio, onReady, onEnd,
  onWords, onCaption, onFacts, onCosts, onTurn, getState, onPlaybackBlocked }) {
  let mic, peer, channel, timer;
  const controller = new AbortController();
  const stopped = () => controller.signal.aborted;
  const send = message => channel.send(JSON.stringify(message));
  const events = liveEvents({
    onWords, onCaption, onFacts, onCosts, onTurn, getState,
    onComplete: () => end('', { autoGenerate: true }),
    send, fail: () => end(explainFailure()),
  });

  function end(reason = '', meta = {}) {
    if (stopped()) return;
    controller.abort();
    clearTimeout(timer);
    if (channel?.readyState === 'open') {
      try { send({ event_type: 'interaction.complete' }); } catch { /* Already closed. */ }
    }
    mic?.getTracks().forEach(track => track.stop());
    channel?.close();
    peer?.close();
    audio.pause();
    audio.srcObject = null;
    events.flush();
    onEnd(reason, { conversation: events.getConversation(), autoGenerate: !!meta.autoGenerate });
  }

  async function connect() {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (stopped()) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    mic = stream;
    timer = setTimeout(() => end('Voice took too long to connect. Please try again.'), 30000);
    const track = mic.getAudioTracks()[0];
    track.onended = () => end('Your microphone disconnected. Reconnect it and try again.');
    peer = new RTCPeerConnection();
    peer.addTrack(track, mic);
    peer.addTransceiver('video', { direction: 'recvonly' });
    peer.ontrack = event => {
      if (stopped() || event.track.kind !== 'audio') return;
      audio.srcObject = new MediaStream([event.track]);
      audio.play().catch(() => { if (!stopped()) onPlaybackBlocked(); });
    };
    peer.onconnectionstatechange = () => {
      if (['failed', 'closed', 'disconnected'].includes(peer.connectionState)) end(explainFailure());
    };

    channel = peer.createDataChannel('events');
    channel.binaryType = 'arraybuffer';
    channel.onclose = channel.onerror = () => end(explainFailure());
    channel.onmessage = ({ data }) => {
      if (stopped()) return;
      let frame;
      try {
        frame = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data));
      } catch {
        end(explainFailure());
        return;
      }
      try {
        events.receive(frame);
      } catch (err) {
        console.error('[CatalogLive] event handler failed', err);
      }
    };

    const [session, offer, picture] = await Promise.all([getSession(language), peer.createOffer(), craftFrame(photo)]);
    if (stopped()) return;
    if (!session?.auth_token?.startsWith('auth_tokens/') || !session.interaction_id) throw new Error('Invalid session');
    channel.onopen = () => {
      if (stopped()) return;
      clearTimeout(timer);
      try {
        if (picture) send({ event_type: 'input.video.append', mime_type: 'image/jpeg', data: picture });
        const context = JSON.stringify({ ...craft, notes: craft.notes.slice(-4000) });
        send({ event_type: 'input', content: [{ type: 'text', text:
          'Begin the craft conversation now. Here are the existing draft fields for context only. ' + context }] });
        onReady();
      } catch { end(explainFailure()); }
    };

    await peer.setLocalDescription(offer);
    const id = encodeURIComponent(session.interaction_id);
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions/' + id + ':webrtc', {
      method: 'POST', signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': session.auth_token },
      body: JSON.stringify({ offer_sdp: peer.localDescription.sdp }),
    });
    if (!response.ok) throw Object.assign(new Error('Voice negotiation failed'), { status: response.status });
    const { answer_sdp } = await response.json();
    if (!answer_sdp) throw new Error('Missing answer');
    if (!stopped()) await peer.setRemoteDescription({ type: 'answer', sdp: answer_sdp });
  }

  connect().catch(err => end(explainFailure(err)));
  return {
    stop: () => end(),
    mute: muted => mic?.getAudioTracks().forEach(track => { track.enabled = !muted; }),
  };
}
