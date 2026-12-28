import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Globe, LoaderCircle, Mic, MicOff, PhoneOff, Sparkles, Volume2, AudioLines } from 'lucide-react';
import { extractLiveDraft, languages, requestSession, startLive } from '../services/catalogLive.js';
import { connectToStudio, openVoiceTab, sessionFromStudio, voiceOrigin } from '../services/catalogVoiceTab.js';

const primary = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white bg-[#933D1E] hover:bg-[#7E3216] disabled:opacity-60';
const field = 'mt-1 block w-full rounded-xl border border-[#DCCDBD] bg-white p-3 text-sm font-normal text-stone-900 focus:outline-2 focus:outline-[#933D1E]';

export default function CatalogVoice({ language, setLanguage, craft, setCraft, costs, setCosts,
  photo, offline, onBack, onNext, onGenerateDraft, port }) {
  const [phase, setPhase] = useState('idle');
  const [refining, setRefining] = useState(false);
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(false);
  const [needsPlay, setNeedsPlay] = useState(false);
  const [caption, setCaption] = useState(null);
  const [autoDraft, setAutoDraft] = useState(false);
  const [hasTranscript, setHasTranscript] = useState(false);
  const controls = useRef(null);
  const audio = useRef(null);
  const mountedRef = useRef(true);
  const liveCraftRef = useRef(craft);
  const liveCostsRef = useRef(costs);
  const langRef = useRef(language);
  const lastTranscriptRef = useRef([]);
  const active = phase === 'live';
  const busy = phase !== 'idle' || refining;
  const needsTab = !window.isSecureContext && !!voiceOrigin(location.origin);
  const blocked = offline ? 'Voice needs an internet connection. You can type your details offline.'
    : !window.isSecureContext && !needsTab ? 'Open the studio over HTTPS to allow microphone access.'
    : !needsTab && (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
      ? 'Voice is unavailable in this browser. Try Chrome or type below.' : '';

  langRef.current = language;
  if (phase === 'idle') {
    liveCraftRef.current = craft;
    liveCostsRef.current = costs;
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    function stop() { controls.current?.stop(); }
    function hide() { if (document.hidden && !needsTab) stop(); }
    window.addEventListener('pagehide', stop);
    window.addEventListener('offline', stop);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('offline', stop);
      window.removeEventListener('pagehide', stop);
      document.removeEventListener('visibilitychange', hide);
      stop();
    };
  }, [needsTab, offline, language]);

  // Run auto-draft after React commits the flushed and refined craft & cost updates.
  useEffect(() => {
    if (!autoDraft || phase !== 'idle' || refining) return;
    setAutoDraft(false);
    onGenerateDraft?.();
  }, [autoDraft, phase, refining, onGenerateDraft]);

  function applyRefined(result) {
    if (!result || typeof result !== 'object') return;
    setCraft(prev => ({
      ...prev,
      ...(result.product_name ? { name: result.product_name } : {}),
      ...(Array.isArray(result.materials) && result.materials.length > 0
        ? { materials: result.materials.join(', ').slice(0, 500) }
        : {}),
      ...(result.craft_details ? { notes: result.craft_details } : {}),
    }));
    if (setCosts && result.costs && typeof result.costs === 'object') {
      const patch = {};
      for (const [k, v] of Object.entries(result.costs)) {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) patch[k] = String(v);
      }
      if (Object.keys(patch).length > 0) {
        setCosts(prev => ({ ...prev, ...patch }));
      }
    }
  }

  async function refineDetails({ transcript = [], notes = '', afterAutoGenerate = false } = {}) {
    if (offline || port || (!transcript.length && !notes.trim())) {
      if (afterAutoGenerate && onGenerateDraft && mountedRef.current) setAutoDraft(true);
      return;
    }
    setRefining(true);
    setError('');
    try {
      const refined = await extractLiveDraft({
        language: langRef.current,
        transcript,
        notes,
        craft: liveCraftRef.current,
        costs: liveCostsRef.current,
      });
      if (!mountedRef.current) return;
      applyRefined(refined);
    } catch {
      if (mountedRef.current) {
        setError('Could not auto-refine right now. Your notes are still here to edit.');
      }
    } finally {
      if (mountedRef.current) {
        setRefining(false);
        if (afterAutoGenerate && onGenerateDraft) setAutoDraft(true);
      }
    }
  }

  function finish(reason, meta = {}) {
    controls.current = null;
    if (!mountedRef.current) return;
    setPhase('idle');
    setMuted(false);
    setNeedsPlay(false);
    setCaption(null);
    setError(reason);
    const transcript = Array.isArray(meta.conversation) ? meta.conversation : [];
    if (transcript.length > 0) {
      lastTranscriptRef.current = transcript;
      setHasTranscript(true);
    }
    const notes = liveCraftRef.current?.notes || '';
    const shouldRefine = !port && !offline && (transcript.length > 0 || (meta.autoGenerate && notes.trim()));
    if (shouldRefine) {
      void refineDetails({ transcript, notes, afterAutoGenerate: !!meta.autoGenerate });
    } else if (meta.autoGenerate && onGenerateDraft) {
      setAutoDraft(true);
    }
  }

  function start() {
    if (controls.current || blocked || refining) return;
    setError('');
    setAutoDraft(false);
    lastTranscriptRef.current = [];
    setHasTranscript(false);
    liveCraftRef.current = { ...craft };
    liveCostsRef.current = costs ? { ...costs } : null;
    if (needsTab) {
      controls.current = openVoiceTab({ language, craft, photo }, (updated, lang) => {
        setLanguage(lang);
        setCraft(updated);
      }, finish);
      if (controls.current) setPhase('tab');
      else setError('Allow pop-ups to open the voice tab, or type below.');
      return;
    }
    setPhase('connecting');
    controls.current = startLive({
      language, craft, photo, audio: audio.current,
      getSession: port ? lang => sessionFromStudio(port, lang) : requestSession,
      onReady: () => setPhase('live'),
      onEnd: finish,
      onPlaybackBlocked: () => setNeedsPlay(true),
      onCaption: (source, text) => setCaption({ source, text }),
      onWords: words => {
        const nextNotes = [liveCraftRef.current.notes.trim(), words].filter(Boolean).join('\n');
        liveCraftRef.current = { ...liveCraftRef.current, notes: nextNotes };
        setCraft(prev => ({ ...prev, notes: [prev.notes.trim(), words].filter(Boolean).join('\n') }));
      },
      onFacts: patch => {
        liveCraftRef.current = { ...liveCraftRef.current, ...patch };
        setCraft(prev => ({ ...prev, ...patch }));
      },
      onCosts: setCosts ? patch => {
        liveCostsRef.current = { ...(liveCostsRef.current || {}), ...patch };
        setCosts(prev => ({ ...prev, ...patch }));
      } : undefined,
    });
  }

  const totalCost = costs
    ? (Number(costs.material) || 0) + (Number(costs.labour) || 0) + (Number(costs.packaging) || 0) + (Number(costs.other) || 0)
    : 0;

  const canRefine = !busy && !offline && !port && (craft.notes.trim().length > 0 || hasTranscript);

  const status = refining ? 'Refining your details…'
    : phase === 'connecting' ? 'Connecting to Gemini…'
    : phase === 'tab' ? 'Continue in the voice tab'
    : active ? (muted ? 'Microphone muted' : 'Live · Mic on') : 'Gemini Live';

  return (
    <section className="space-y-3 pt-1 sm:space-y-4">
      <audio ref={audio} autoPlay playsInline />
      <div className="rounded-2xl border border-[#E5D5C5] bg-gradient-to-br from-white to-[#F8EADC] p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-2 text-sm font-bold text-[#773318]" aria-live="polite">
            {refining ? <LoaderCircle className="h-4 w-4 animate-spin text-[#933D1E]" />
              : <AudioLines className={'h-5 w-5 ' + (active && !muted ? 'text-emerald-700 motion-safe:animate-pulse' : '')} />}
            {status}
          </h4>
          <label className="flex items-center gap-1.5 rounded-xl border border-[#EADFCF] bg-white px-2">
            <Globe className="h-4 w-4 text-[#933D1E]" />
            <select aria-label="Conversation language" className="max-w-40 bg-transparent py-2 text-xs font-semibold"
              value={language} disabled={busy} onChange={e => setLanguage(e.target.value)}>
              {Object.entries(languages).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
          </label>
        </div>
        <div className="mx-auto my-3 max-w-lg text-center">
          {refining ? (
            <p className="text-sm leading-relaxed text-[#58483B]">
              Neatly filling your product name, materials, craft details, and costs from what you said…
            </p>
          ) : caption?.text ? (
            <p className="max-h-28 overflow-y-auto text-sm leading-relaxed break-words" translate="no">
              <strong>{caption.source === 'user' ? 'You' : 'Gemini'} </strong>{caption.text}
            </p>
          ) : (
            <p className="text-sm leading-relaxed text-[#58483B]">
              {active ? 'Speak naturally about your product, materials, and costs. When you end or say done, AI refines and fills every field.'
                : phase === 'tab' ? 'Tap Use details there to bring your notes back here.'
                : 'Speak naturally in your language — Gemini listens and neatly fills product name, materials, details, and costs.'}
            </p>
          )}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {!busy && !blocked && (
            <button type="button" onClick={start} className={primary}>
              <Mic size={18} />{needsTab ? 'Open Gemini Live' : 'Start Gemini Live'}
            </button>
          )}
          {active && (
            <button type="button" aria-pressed={muted}
              className="flex items-center gap-2 rounded-xl border border-[#DCCDBD] bg-white px-4 py-2 text-sm font-bold"
              onClick={() => { controls.current?.mute(!muted); setMuted(!muted); }}>
              {muted ? <MicOff size={17} /> : <Mic size={17} />}{muted ? 'Unmute' : 'Mute'}
            </button>
          )}
          {phase === 'tab' && <button type="button" className={primary} onClick={() => controls.current?.focus()}>Go to voice tab</button>}
          {phase !== 'idle' && (
            <button type="button" onClick={() => controls.current?.stop()} className={primary + ' bg-red-800'}>
              {phase === 'connecting' ? <LoaderCircle size={17} className="animate-spin" /> : <PhoneOff size={17} />}
              {active ? 'End conversation' : 'Cancel'}
            </button>
          )}
          {needsPlay && (
            <button type="button" className={primary}
              onClick={() => audio.current.play().then(() => setNeedsPlay(false)).catch(() => setError('Check your browser’s sound settings.'))}>
              <Volume2 size={18} />Enable sound
            </button>
          )}
        </div>
        {!busy && !blocked && <p className="mt-3 text-center text-xs leading-relaxed text-[#6B5B51]">
          {needsTab ? 'This site uses HTTP. Your microphone opens in a separate HTTPS tab.'
            : 'Gemini receives your voice and notes' + (photo ? ' plus a small craft photo' : '') + ' when you start.'}
        </p>}
        {(blocked || error) && <p role="alert" className="mt-2 text-center text-sm text-red-900">{blocked || error}</p>}
      </div>

      <div className="space-y-3 text-xs font-bold text-[#58483B]">
        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="catalog-craft-details">Craft details</label>
            {canRefine && (
              <button type="button"
                onClick={() => void refineDetails({ transcript: lastTranscriptRef.current, notes: craft.notes })}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DCCDBD] bg-white px-2.5 py-1 text-[11px] font-bold text-[#933D1E] hover:bg-[#FAF7F2]">
                <Sparkles size={12} /> Refine &amp; fill
              </button>
            )}
          </div>
          <textarea id="catalog-craft-details" rows={3} className={field + ' resize-y'} value={craft.notes} readOnly={busy}
            placeholder="Speak or type naturally — e.g. plastic tho flower basket chesa, material 100, labour 200."
            onChange={e => setCraft({ ...craft, notes: e.target.value })} />
        </div>
        <div className="grid grid-cols-1 gap-2 min-[370px]:grid-cols-2 sm:gap-3">
          <label>Product name
            <input className={field} value={craft.name} readOnly={busy} maxLength={255} placeholder="e.g. Dupatta"
              onChange={e => setCraft({ ...craft, name: e.target.value })} />
          </label>
          <label>Materials
            <input className={field} value={craft.materials} readOnly={busy} maxLength={500} placeholder="e.g. Silk, dyes"
              onChange={e => setCraft({ ...craft, materials: e.target.value })} />
          </label>
        </div>

        {costs && setCosts && (
          <div className="space-y-2 rounded-2xl border border-[#EADFCF] bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#2A1E17]">Costs (₹) — auto-filled from voice</span>
              {totalCost > 0 && (
                <span className="text-[11px] font-bold text-emerald-700">
                  Total ₹{totalCost} · Min fair ₹{Math.round(totalCost * 1.20)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[
                ['material', 'Material', '450'],
                ['labour', 'Labour', '400'],
                ['packaging', 'Packaging', '60'],
                ['other', 'Other', '40'],
                ['selling_price', 'Selling', '1200'],
              ].map(([key, label, ph]) => (
                <label key={key} className="text-[11px] font-semibold text-[#6B5B51]">{label} (₹)
                  <input type="number" min="0" readOnly={busy} placeholder={ph}
                    value={costs[key] ?? ''}
                    onChange={e => setCosts({ ...costs, [key]: e.target.value === '' ? '' : parseFloat(e.target.value) })}
                    className="mt-1 block w-full rounded-xl border border-[#DCCDBD] bg-[#FAF7F2] px-2.5 py-2 text-xs font-semibold text-stone-900 focus:bg-white focus:outline-2 focus:outline-[#933D1E]" />
                </label>
              ))}
            </div>
          </div>
        )}

        <p className="font-normal">
          {refining ? 'Refining your spoken details into clean fields…'
            : phase !== 'idle' ? 'End the conversation to auto-refine and edit your details.'
            : 'Review or edit your details before generating your draft.'}
        </p>
      </div>
      {port && <p className="text-xs text-[#6B5B51]">Only the details above will go back to your original HTTP tab when you tap Use details.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EADFCF] pt-3">
        <button type="button" onClick={onBack} className="text-xs font-bold text-[#6B5B51]">{port ? 'Cancel' : '← Photo'}</button>
        <div className="flex items-center gap-2">
          {onGenerateDraft && (
            <button type="button" disabled={busy} onClick={onNext}
              className="rounded-xl border border-[#DCCDBD] bg-white px-3 py-2.5 text-xs font-bold text-[#58483B] disabled:opacity-60">
              Edit costs
            </button>
          )}
          <button type="button" disabled={busy} onClick={onGenerateDraft || onNext} className={primary}>
            {port ? 'Use details' : onGenerateDraft ? 'Generate draft' : 'Cost & Margin'} <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </section>
  );
}

export function CatalogVoiceTab() {
  const [port, setPort] = useState(null);
  const [craft, setCraft] = useState(null);
  const [language, setLanguage] = useState('te');
  const [photo, setPhoto] = useState('');
  const [lost, setLost] = useState(false);
  useEffect(() => connectToStudio((data, channel) => {
    setLanguage(data.language);
    setPhoto(data.photo);
    setCraft(data.craft);
    setPort(channel);
  }), []);
  useEffect(() => {
    const check = setInterval(() => {
      if (!window.opener || window.opener.closed) setLost(true);
    }, 1000);
    const timeout = setTimeout(() => { if (!port) setLost(true); }, 12000);
    return () => { clearInterval(check); clearTimeout(timeout); port?.close(); };
  }, [port]);
  return (
    <main className="mx-auto w-full max-w-xl p-5">
      <h1 className="mb-4 text-lg font-bold">Artisan AI · Craft catalog</h1>
      {lost ? <p>Return to your original studio tab and reopen Gemini Live.</p>
        : port ? <CatalogVoice {...{ port, language, setLanguage, craft, setCraft, photo }}
            onBack={() => window.close()} onNext={() => port.postMessage({ type: 'apply', craft, language })} />
        : <p role="status">Connecting to your studio…</p>}
    </main>
  );
}
