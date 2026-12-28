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

function normalizeSource(raw, isInput = false) {
  if (isInput) return 'user';
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'user' || s === 'artisan' || s === 'human') return 'user';
  if (s === 'model' || s === 'assistant' || s === 'gemini') return 'model';
  return s;
}

// Gemini emits separate transcripts. Only the artisan's words belong in live notes,
// while the full Q&A conversation is kept for live/post-call structured extraction.
export function liveEvents({ onWords, onCaption, onFacts, onCosts, onTurn, onComplete, onDebug, getState, send, fail }) {
  const turns = new Map();
  const conversation = [];
  let pendingComplete = false;
  const debug = {
    eventCount: 0,
    msgCount: 0,
    firstKeys: '',
    dcOut: '',
    dcIn: '',
    eventTypes: [],
    sources: [],
    userTurns: 0,
    modelTurns: 0,
    toolCalls: 0,
    lastTool: '',
    lastServerError: '',
  };
  function track(list, value, max = 10) {
    if (!value || list.includes(value) || list.length >= max) return;
    list.push(value);
  }
  function emitDebug() {
    onDebug?.({
      ...debug,
      eventTypes: debug.eventTypes.slice(),
      sources: debug.sources.slice(),
    });
  }
  function finish(id) {
    const turn = turns.get(id);
    turns.delete(id);
    const text = (turn?.final || turn?.interim || '').trim();
    if (!text) return;
    if (turn?.source === 'user' || turn?.source === 'model') {
      conversation.push({ role: turn.source, text: text.slice(0, 4000) });
      if (conversation.length > 120) conversation.shift();
      if (turn.source === 'user') debug.userTurns++;
      else debug.modelTurns++;
      emitDebug();
    }
    if (turn?.source === 'user') onWords(text);
    if (turn?.source === 'user' || turn?.source === 'model') {
      onTurn?.(conversation.slice(), turn.source, text);
    }
  }
  function receive(event) {
    if (!event || typeof event !== 'object') return;
    debug.msgCount++;
    const type = event.event_type || event.type || '';
    const id = event.transcript_id || '';
    if (!type && !debug.firstKeys) {
      debug.firstKeys = Object.keys(event).slice(0, 6).join(',');
      emitDebug();
    }
    if (type) {
      debug.eventCount++;
      track(debug.eventTypes, type, 12);
    }
    if (type === 'output.transcript.start' || type === 'input.transcript.start') {
      const source = normalizeSource(event.source, type === 'input.transcript.start');
      if (source) track(debug.sources, source, 6);
      const key = id || (source ? 'src:' + source : (type === 'input.transcript.start' ? 'input' : 'output'));
      turns.set(key, { source, final: '', interim: '' });
      emitDebug();
    } else if (type === 'output.transcript.delta' || type === 'input.transcript.delta') {
      const isInput = type === 'input.transcript.delta';
      const rawSource = normalizeSource(event.source, isInput);
      if (rawSource) track(debug.sources, rawSource, 6);
      const key = id || (rawSource ? 'src:' + rawSource : (isInput ? 'input' : 'output'));
      let turn = turns.get(key);
      if (!turn && (isInput || rawSource)) {
        turn = { source: rawSource, final: '', interim: '' };
        turns.set(key, turn);
      }
      const chunk = typeof event.text === 'string' ? event.text
        : typeof event.delta === 'string' ? event.delta
        : typeof event.transcript === 'string' ? event.transcript : '';
      if (!turn || !chunk) return;
      if (event.transcription_type === 'interim') turn.interim = chunk;
      else {
        turn.final += chunk;
        turn.interim = '';
      }
      onCaption(turn.source, turn.final + turn.interim);
    } else if (type === 'output.transcript.stop' || type === 'input.transcript.stop') {
      const isInput = type === 'input.transcript.stop';
      const rawSource = normalizeSource(event.source, isInput);
      const key = id || (rawSource ? 'src:' + rawSource : (isInput ? 'input' : 'output'));
      if (turns.has(key)) finish(key);
      else if (!id && !event.source && !isInput) {
        for (const openKey of Array.from(turns.keys())) finish(openKey);
      }
    } else if (type === 'output.interrupted') {
      onCaption('user', '');
    } else if (type === 'function_call' || type === 'output.function_call') {
      const fc = event.function_call && typeof event.function_call === 'object' ? event.function_call : event;
      const fnName = fc.name;
      const callId = fc.call_id ?? fc.id;
      debug.toolCalls++;
      if (fnName === 'finish_interview') {
        debug.lastTool = 'finish_interview';
        emitDebug();
        if (typeof console !== 'undefined' && console.debug) {
          console.debug('[CatalogLive] tool_call', fnName, { call_id: callId });
        }
        send({ event_type: 'function_result', name: fnName, call_id: callId,
          is_error: false, result: { generating_draft: true } });
        pendingComplete = true;
        return;
      }
      const patch = {};
      const costPatch = {};
      let args = fc.arguments ?? fc.args ?? fc.input ?? fc.parameters;
      if (typeof args === 'string') {
        try { args = JSON.parse(args); } catch { args = null; }
      }
      if (typeof console !== 'undefined' && console.debug) {
        console.debug('[CatalogLive] tool_call', fnName, {
          call_id: callId,
          keys: args && typeof args === 'object' ? Object.keys(args) : [],
        });
      }
      if (fnName === 'update_craft' && args && typeof args === 'object') {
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
      debug.lastTool = `${fnName || 'unknown'}:${updated ? savedFields.join(',') : 'empty'}`;
      emitDebug();
      const resultPayload = updated
        ? {
            updated: true,
            saved_fields: savedFields,
            ...(snapshot?.craft ? { current_craft: snapshot.craft } : {}),
            ...(snapshot?.costs ? { current_costs: snapshot.costs } : {}),
          }
        : {
            updated: false,
            error: fnName !== 'update_craft'
              ? 'Unknown tool.'
              : 'No valid craft details or non-negative numeric rupee costs found.',
          };
      send({ event_type: 'function_result', name: fnName, call_id: callId,
        is_error: !updated, result: resultPayload });
    } else if (['error', 'interaction.completed', 'interaction.cancelled', 'interaction.canceled', 'interaction.requires_reconnection'].includes(type)
      || (type === 'interaction.status_update' && ['failed', 'cancelled', 'canceled', 'completed'].includes(event.status))) {
      debug.lastServerError = type === 'interaction.status_update' ? `${type}:${event.status}` : type;
      emitDebug();
      fail(debug.lastServerError);
    } else if (type && debug.eventCount <= 5) {
      emitDebug();
    }
  }
  return {
    receive(frame) {
      pendingComplete = false;
      const list = Array.isArray(frame) ? frame : (Array.isArray(frame?.events) ? frame.events : [frame]);
      for (const event of list) receive(event);
      if (pendingComplete) {
        pendingComplete = false;
        onComplete?.();
      }
    },
    flush() {
      for (const id of Array.from(turns.keys())) finish(id);
    },
    getConversation() {
      return conversation.slice();
    },
    getDebug() {
      return {
        ...debug,
        eventTypes: debug.eventTypes.slice(),
        sources: debug.sources.slice(),
      };
    },
  };
}

function dataAsText(data) {
  if (typeof data === 'string') return data;
  if (data instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(data));
  if (ArrayBuffer.isView(data)) {
    return new TextDecoder().decode(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  }
  return null;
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
  onWords, onCaption, onFacts, onCosts, onTurn, onDebug, getState, onPlaybackBlocked }) {
  let mic, peer, outgoingChannel, activeChannel, timer;
  let greeted = false;
  let pendingPicture = '';
  let readyToGreet = false;
  const channels = new Set();
  const incomingLabels = [];
  const controller = new AbortController();
  const stopped = () => controller.signal.aborted;
  const getOpenChannel = () => {
    if (activeChannel && channels.has(activeChannel) && activeChannel.readyState === 'open') {
      return activeChannel;
    }
    for (const ch of channels) {
      if (ch.readyState === 'open') return ch;
    }
    return undefined;
  };
  const reportChannelDebug = () => {
    onDebug?.({
      ...events.getDebug(),
      dcOut: outgoingChannel?.readyState || '',
      dcIn: incomingLabels.join(',') || '',
    });
  };
  const send = message => {
    const target = getOpenChannel();
    if (!target) throw new Error('DataChannel not open');
    const serialized = JSON.stringify(message);
    target.send(serialized);
  };
  const events = liveEvents({
    onWords, onCaption, onFacts, onCosts, onTurn, getState,
    onDebug: snapshot => {
      onDebug?.({
        ...snapshot,
        dcOut: outgoingChannel?.readyState || '',
        dcIn: incomingLabels.join(',') || '',
      });
    },
    onComplete: () => end('', { autoGenerate: true, endCause: 'finish_interview' }),
    send, fail: detail => end(explainFailure(), { endCause: detail || 'server_event' }),
  });

  function tryGreet() {
    if (stopped() || greeted || !readyToGreet) return;
    const open = getOpenChannel();
    if (!open) return;
    greeted = true;
    clearTimeout(timer);
    try {
      if (pendingPicture) {
        const frameMsg = JSON.stringify({ event_type: 'input.video.append', mime_type: 'image/jpeg', data: pendingPicture });
        const maxSize = peer?.sctp?.maxMessageSize > 0 ? peer.sctp.maxMessageSize : 65536;
        if (new TextEncoder().encode(frameMsg).byteLength <= maxSize) {
          open.send(frameMsg);
        }
      }
      const context = JSON.stringify({ ...craft, notes: craft.notes.slice(-4000) });
      send({ event_type: 'input', content: [{ type: 'text', text:
        'Begin the craft conversation now. Here are the existing draft fields for context only. ' + context }] });
      reportChannelDebug();
      onReady();
    } catch { end(explainFailure(), { endCause: 'dc_open_send_failed' }); }
  }

  function attachDataChannel(ch) {
    if (!ch || channels.has(ch)) return;
    channels.add(ch);
    ch.binaryType = 'arraybuffer';
    if (!activeChannel || activeChannel.readyState !== 'open') activeChannel = ch;
    const onOpen = () => {
      if (stopped()) return;
      activeChannel = ch;
      reportChannelDebug();
      tryGreet();
    };
    ch.onopen = onOpen;
    ch.onmessage = ({ data }) => {
      if (stopped()) return;
      const text = dataAsText(data);
      if (text === null) {
        end(explainFailure(), { endCause: 'bad_binary' });
        return;
      }
      let frame;
      try {
        frame = JSON.parse(text);
      } catch {
        end(explainFailure(), { endCause: 'bad_json' });
        return;
      }
      try {
        events.receive(frame);
      } catch (err) {
        console.error('[CatalogLive] event handler failed', err);
      }
    };
    ch.onerror = () => {
      if (stopped()) return;
      if (!getOpenChannel()) end(explainFailure(), { endCause: 'dc_error' });
    };
    ch.onclose = () => {
      channels.delete(ch);
      if (stopped()) return;
      const fallback = getOpenChannel();
      if (fallback) {
        activeChannel = fallback;
        reportChannelDebug();
        return;
      }
      end(explainFailure(), { endCause: 'dc_close' });
    };
    if (ch.readyState === 'open') onOpen();
  }

  function end(reason = '', meta = {}) {
    if (stopped()) return;
    controller.abort();
    clearTimeout(timer);
    const dcOutSnapshot = outgoingChannel?.readyState || '';
    if (getOpenChannel()) {
      try { send({ event_type: 'interaction.complete' }); } catch { /* Already closed. */ }
    }
    mic?.getTracks().forEach(track => track.stop());
    for (const ch of [...channels]) {
      try { ch.close(); } catch { /* Already closed. */ }
    }
    channels.clear();
    peer?.close();
    audio.pause();
    audio.srcObject = null;
    events.flush();
    onEnd(reason, {
      conversation: events.getConversation(),
      autoGenerate: !!meta.autoGenerate,
      endCause: meta.endCause || 'user_stop',
      debug: {
        ...events.getDebug(),
        dcOut: dcOutSnapshot,
        dcIn: incomingLabels.join(',') || '',
      },
    });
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
    timer = setTimeout(() => end('Voice took too long to connect. Please try again.', { endCause: 'connect_timeout' }), 30000);
    const track = mic.getAudioTracks()[0];
    track.onended = () => end('Your microphone disconnected. Reconnect it and try again.', { endCause: 'mic_ended' });
    peer = new RTCPeerConnection();
    peer.addTrack(track, mic);
    peer.addTransceiver('video', { direction: 'recvonly' });
    peer.ontrack = event => {
      if (stopped() || event.track.kind !== 'audio') return;
      audio.srcObject = new MediaStream([event.track]);
      audio.play().catch(() => { if (!stopped()) onPlaybackBlocked(); });
    };
    peer.onconnectionstatechange = () => {
      if (['failed', 'closed', 'disconnected'].includes(peer.connectionState)) {
        end(explainFailure(), { endCause: 'pc_' + peer.connectionState });
      }
    };
    // Attach server-opened "events" DataChannel just like @google/genai InteractionWebRTCTransport.
    peer.addEventListener('datachannel', event => {
      if (stopped()) return;
      const incoming = event?.channel;
      if (!incoming) return;
      const label = incoming.label ?? '';
      incomingLabels.push(label || 'unnamed');
      reportChannelDebug();
      if (label !== '' && label !== 'events') return;
      attachDataChannel(incoming);
    });

    outgoingChannel = peer.createDataChannel('events');
    attachDataChannel(outgoingChannel);

    const [session, offer, picture] = await Promise.all([getSession(language), peer.createOffer(), craftFrame(photo)]);
    if (stopped()) return;
    if (!session?.auth_token?.startsWith('auth_tokens/') || !session.interaction_id) throw new Error('Invalid session');
    pendingPicture = picture;
    readyToGreet = true;
    tryGreet();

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

  connect().catch(err => end(explainFailure(err), { endCause: 'connect_error:' + (err?.status || err?.name || 'unknown') }));
  return {
    stop: (cause = 'user_stop') => end('', { endCause: cause }),
    mute: muted => mic?.getAudioTracks().forEach(track => { track.enabled = !muted; }),
  };
}
