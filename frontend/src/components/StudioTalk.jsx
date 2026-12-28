import { useEffect, useRef, useState } from 'react';
import { AudioLines, Camera, ImagePlus, X } from 'lucide-react';
import CatalogVoice from './CatalogVoice';

// Unified phone flow: Step 1 upload craft photo -> Step 2 single Gemini Live voice & auto-fill screen.
export default function StudioTalk({ lang, setLang, draft, update, photos, setPhotos, compress, onClose, generate, classic, offline }) {
  const [skipPhoto, setSkipPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const panel = useRef(null);
  const input = useRef(null);
  const alive = useRef(true);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const te = lang === 'te';
  const tr = (en, t) => (te ? t : en);
  const showPhotoStep = photos.length === 0 && !skipPhoto;

  useEffect(() => {
    alive.current = true;
    panel.current?.showModal();
    return () => { alive.current = false; };
  }, []);

  const craft = {
    name: draft.title || '',
    materials: draft.materials || '',
    notes: draft.story || '',
  };
  const costs = {
    material: draft.material ?? '',
    labour: draft.labour ?? '',
    packaging: draft.packaging ?? '',
    other: draft.other ?? '',
    selling_price: draft.price ?? '',
  };

  function applyCraft(updater) {
    const cur = draftRef.current;
    const prevCraft = { name: cur.title || '', materials: cur.materials || '', notes: cur.story || '' };
    const nextCraft = typeof updater === 'function' ? updater(prevCraft) : updater;
    const nextDraft = {
      ...cur,
      title: nextCraft.name ?? cur.title,
      materials: nextCraft.materials ?? cur.materials,
      story: nextCraft.notes ?? cur.story,
    };
    draftRef.current = nextDraft;
    update(nextDraft);
  }

  function applyCosts(updater) {
    const cur = draftRef.current;
    const prevCosts = {
      material: cur.material ?? '',
      labour: cur.labour ?? '',
      packaging: cur.packaging ?? '',
      other: cur.other ?? '',
      selling_price: cur.price ?? '',
    };
    const nextCosts = typeof updater === 'function' ? updater(prevCosts) : updater;
    const nextDraft = {
      ...cur,
      material: nextCosts.material ?? cur.material,
      labour: nextCosts.labour ?? cur.labour,
      packaging: nextCosts.packaging ?? cur.packaging,
      other: nextCosts.other ?? cur.other,
      price: nextCosts.selling_price ?? cur.price,
    };
    draftRef.current = nextDraft;
    update(nextDraft);
  }

  async function addFiles(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    if (files.length + photos.length > 4) {
      setStatus(tr('Choose up to four photos.', 'నాలుగు ఫోటోలు మాత్రమే.'));
      return;
    }
    setBusy(true);
    setStatus('');
    try {
      const images = await Promise.all(files.map(f => compress(f, 840, 0.77)));
      if (images.some(x => !x?.startsWith('data:image/jpeg;base64,') || x.length > 750000)) {
        throw new Error('too large');
      }
      if (alive.current) {
        setPhotos([...photos, ...images]);
        setSkipPhoto(true);
      }
    } catch {
      if (alive.current) setStatus(tr('Try a smaller photo.', 'చిన్న ఫోటో ప్రయత్నించండి.'));
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  return (
    <dialog ref={panel} className="talk" aria-label="Gemini Live Studio" onCancel={onClose}>
      <section>
        <header>
          <AudioLines size={22} />
          <b>{tr('Gemini Live', 'జెమినీ లైవ్')}</b>
          <select disabled={busy} aria-label="Language" value={lang} onChange={e => setLang(e.target.value)}>
            {Object.entries({ te: 'తెలుగు', en: 'English', hi: 'हिन्दी', ta: 'தமிழ்', bn: 'বাংলা' }).map(([code, title]) => (
              <option key={code} value={code}>{title}</option>
            ))}
          </select>
          <button aria-label="Close" onClick={onClose}><X size={20} /></button>
        </header>

        <input type="file" multiple accept="image/*" hidden ref={input} onChange={addFiles} />

        {showPhotoStep ? (
          <div className="flex-1 overflow-y-auto p-5 flex flex-col items-center justify-center text-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[#F8EADC] border border-[#E5D5C5] flex items-center justify-center text-[#933D1E]">
              <Camera size={30} />
            </div>
            <div className="space-y-1.5 max-w-xs">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#933D1E]">
                {tr('Step 1 of 2', 'దశ 1 / 2')}
              </p>
              <h3 className="text-lg font-extrabold text-[#2A1E17]">
                {tr('Upload your craft photo first', 'ముందుగా మీ వస్తువు ఫోటో అప్‌లోడ్ చేయండి')}
              </h3>
              <p className="text-xs leading-relaxed text-[#6B5B51]">
                {tr(
                  'Upload a photo, then start Gemini Live to speak naturally and auto-fill product name, materials, details & costs.',
                  'ఫోటో అప్‌లోడ్ చేసి Gemini Live తో సహజంగా మాట్లాడండి — పేరు, మెటీరియల్, వివరాలు & ఖర్చులు ఆటోమేటిక్‌గా నిండుతాయి.'
                )}
              </p>
            </div>
            {status && <p role="status" className="text-xs font-semibold text-red-900">{status}</p>}
            <button
              type="button"
              disabled={busy}
              onClick={() => input.current?.click()}
              className="w-full max-w-xs inline-flex items-center justify-center gap-2 rounded-2xl bg-[#933D1E] px-5 py-3.5 text-sm font-bold text-white shadow-md disabled:opacity-60"
            >
              <Camera size={18} />
              {busy ? tr('Uploading…', 'అప్‌లోడ్ అవుతోంది…') : tr('Upload photo & continue', 'ఫోటో అప్‌లోడ్ చేసి కొనసాగండి')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setSkipPhoto(true)}
              className="text-xs font-bold text-[#6B5B51] underline underline-offset-4"
            >
              {tr('Continue without photo', 'ఫోటో లేకుండా కొనసాగండి')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={classic}
              className="text-[11px] font-semibold text-[#8C7B6E]"
            >
              {tr('Use classic form', 'పాత ఫారం వాడండి')}
            </button>
          </div>
        ) : (
          <div className="p-3 overflow-y-auto flex-1 space-y-3">
            <div className="flex items-center gap-3 rounded-2xl border border-[#EADFCF] bg-white p-2.5">
              {photos[0] ? (
                <img src={photos[0]} alt="Craft cover" className="h-14 w-14 rounded-xl object-cover shrink-0" />
              ) : (
                <div className="h-14 w-14 rounded-xl bg-[#F8EADC] flex items-center justify-center text-[#933D1E] shrink-0">
                  <ImagePlus size={22} />
                </div>
              )}
              <div className="min-w-0 flex-1 text-xs">
                <p className="font-bold text-[#2A1E17]">
                  {photos[0]
                    ? tr(`${photos.length} photo${photos.length > 1 ? 's' : ''} ready`, `${photos.length} ఫోటో${photos.length > 1 ? 'లు' : ''} సిద్ధంగా ఉంది`)
                    : tr('No photo added yet', 'ఇంకా ఫోటో లేదు')}
                </p>
                <p className="text-[#6B5B51]">
                  {photos[0]
                    ? tr('Tap Start Gemini Live to speak naturally.', 'మాట్లాడటానికి Start Gemini Live నొక్కండి.')
                    : tr('Add a photo so Gemini can see your craft.', 'Gemini చూడటానికి ఫోటో జోడించండి.')}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => input.current?.click()}
                className="shrink-0 rounded-xl border border-[#DCCDBD] bg-[#FAF7F2] px-2.5 py-1.5 text-[11px] font-bold text-[#933D1E]"
              >
                {photos[0] ? tr('Add / Change', 'మార్చు') : tr('Add photo', 'ఫోటో')}
              </button>
            </div>
            {status && <p role="status" className="text-xs font-semibold text-red-900">{status}</p>}

            <CatalogVoice
              language={lang}
              setLanguage={setLang}
              craft={craft}
              setCraft={applyCraft}
              costs={costs}
              setCosts={applyCosts}
              photo={photos[0] || ''}
              offline={offline}
              onBack={() => { setSkipPhoto(false); if (photos.length === 0) setStatus(''); else classic(); }}
              onNext={classic}
              onGenerateDraft={generate}
            />
          </div>
        )}
      </section>
    </dialog>
  );
}
