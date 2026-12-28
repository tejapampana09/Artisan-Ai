import { useEffect, useRef, useState } from 'react';
import { ArrowUp, AudioLines, Camera, Mic, Square, X, Volume2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useSummary } from './PhoneStudio';
import CatalogVoice from './CatalogVoice';

const fields = [
  ['title','Product','వస్తువు'],['materials','Materials','పదార్థాలు'],['story','How it’s made','తయారీ విధానం'],
  ['stock','Stock','నిల్వ'],['material','Materials ₹','ముడి సరుకు ₹'],['labour','Labour ₹','శ్రమ ₹'],
  ['packaging','Packing ₹','ప్యాకింగ్ ₹'],['other','Other ₹','ఇతర ఖర్చులు ₹'],['price','Price ₹','అమ్మకం ధర ₹']
];

export default function StudioTalk({messages,setMessages,skipped,setSkipped,mode,lang,setLang,draft,update,photos,setPhotos,compress,onClose,generate,classic,offline}) {
  const stats=useSummary();
  const [cloud,setCloud]=useState(true);
  const [liveOpen,setLiveOpen]=useState(false);
  const [skipPhoto,setSkipPhoto]=useState(false);
  const [pendingLive,setPendingLive]=useState(false);
  const [text,setText]=useState('');
  const [status,setStatus]=useState('');
  const [phase,setPhase]=useState('idle');
  const [busy,setBusy]=useState(false);
  const te=lang==='te';
  const tr=(en,t)=>te?t:en;
  const voice=useRef({epoch:0,active:false});
  const lastSend=useRef(null);
  const log=useRef(null);
  const panel=useRef(null);
  const input=useRef(null);
  const alive=useRef(true);
  const draftRef=useRef(draft);
  draftRef.current=draft;
  const locale=({te:'te-IN',hi:'hi-IN',bn:'bn-IN',ta:'ta-IN',en:'en-IN'})[lang]||'en-IN';
  const hello=mode==='sell'?tr('What did you make? Add a photo or tell me the product name.','మీరు ఏం తయారు చేశారు? ఫోటో జోడించండి లేదా పేరు చెప్పండి.'):tr('What did you make? You can also ask about orders or pricing.','మీరు ఏం తయారు చేశారు? ధర, ఆర్డర్ల గురించి కూడా అడగొచ్చు.');
  const knowAI=Boolean(stats?.ai_available && cloud);
  const needsPhotoFirst = !liveOpen && photos.length === 0 && !skipPhoto && messages.length === 0;
  const cost=['material','labour','packaging','other'].reduce((n,k)=>n+Number(draft[k]||0),0);

  const craft = { name: draft.title || '', materials: draft.materials || '', notes: draft.story || '' };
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

  const valid=fields.slice(3).every(([k])=>draft[k]==null||draft[k]===''||
    (Number(draft[k])>=(k==='price'?.01:0)&&Number(draft[k])<=(k==='stock'?999999:99999999.99)&&
      (k==='stock'?Number.isInteger(Number(draft[k])):/^\d+(\.\d{1,2})?$/.test(String(draft[k])))));
  // Each microphone session owns one recognition and one speech playback at a time.
  function stop() {
    const v=voice.current;
    v.active=false; v.epoch++;
    clearTimeout(v.timer);
    if(v.mic){v.mic.onend=null;v.mic.abort();v.mic=null;}
    if(v.speech){window.speechSynthesis?.cancel();v.speech=null;}
    if(alive.current)setPhase('idle');
  }
  useEffect(()=>{
    alive.current=true;
    const hide=()=>{if(document.hidden)stop();};
    document.addEventListener('visibilitychange',hide);
    panel.current.showModal();
    return ()=>{alive.current=false;stop();document.removeEventListener('visibilitychange',hide);};
  },[]);
  useEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight;},[messages,busy,liveOpen]);

  function listen() {
    stop(); setStatus('');
    const Rec=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!Rec){setStatus(tr('Voice unavailable here. Type or use keyboard dictation.','మైక్ అందుబాటులో లేదు. కీబోర్డ్ మైక్ వాడండి.'));return;}
    const v=voice.current;
    v.active=true;
    const id=v.epoch;
    let words='';
    try{
      const mic=new Rec();
      v.mic=mic;mic.lang=locale;mic.continuous=false;mic.interimResults=true;
      mic.onresult=e=>{
        if(v.epoch!==id)return;
        const results=Array.from(e.results);
        const preview=results.map(r=>r[0].transcript).join(' ').trim();
        setText(preview);
        if(results.every(r=>r.isFinal)){words=preview;mic.stop();}
      };
      mic.onerror=()=>{if(v.epoch===id){stop();setStatus(tr('Could not hear you. Check microphone access or type.','మాట వినిపించలేదు. మైక్ అనుమతి చూసి మళ్లీ ప్రయత్నించండి.'));}};
      mic.onend=()=>{
        if(v.epoch!==id)return;
        clearTimeout(v.timer); v.mic=null;
        if(words)lastSend.current(words,true);
        else {stop();setStatus(tr('Paused. Tap the mic to continue.','మళ్లీ మాట్లాడటానికి మైక్ నొక్కండి.'));}
      };
      mic.start();setPhase('listening');
      v.timer=setTimeout(()=>{if(id===v.epoch)stop();},25000);
    }catch{stop();setStatus(tr('Type your answer below.','మీ జవాబు టైప్ చేయండి.'));}
  }

  function speak(reply,resume=false){
    stop();
    const v=voice.current,id=v.epoch;
    const synth=window.speechSynthesis;
    const available=synth?.getVoices()||[];
    const match=available.find(a=>a.lang.toLowerCase().startsWith(locale.slice(0,2)));
    if(!synth || !window.SpeechSynthesisUtterance || (available.length&&!match)){
      setStatus(tr('No matching voice. Read the reply and tap the mic.','ఈ భాషకు వాయిస్ లేదు. జవాబు చదివి మైక్ నొక్కండి.'));return;
    }
    const u=new SpeechSynthesisUtterance(reply);
    u.lang=locale;if(match)u.voice=match;
    u.onend=()=>{
      if(v.epoch!==id)return;
      v.speech=null;setPhase('idle');
      if(resume)v.timer=setTimeout(()=>{if(id===v.epoch)listen();},300);
    };
    u.onerror=()=>{if(v.epoch===id)stop();};
    v.speech=u;v.active=resume;setPhase('speaking');
    synth.speak(u);
  }

  async function send(raw,byVoice=false) {
    const message=raw.trim();
    if(!message||busy)return;
    if(!valid){stop();return;}
    if(!byVoice)stop();
    const id=voice.current.epoch;
    const history=messages.filter(m=>m.source!=="records").slice(-10).map(({role,text})=>({role,text}));
    const sent={role:'user',text:message};
    setMessages(m=>[...m,sent]);setBusy(true);setPhase(byVoice?'voice-wait':'waiting');setText('');setStatus('');
    try{
      const res=await apiRequest('/ai/studio-turn',{domain:'STUDIO',method:'POST',timeoutMs:26000,
        body:JSON.stringify({message,language:lang,draft,history,skipped,use_ai:knowAI,photo:knowAI?photos[0]||null:null})});
      if(!alive.current)return;
      update(res.draft);setSkipped(res.skipped);
      setMessages(m=>[...m,{role:'assistant',text:res.reply,source:res.source}]);
      if(byVoice&&id===voice.current.epoch&&voice.current.active) speak(res.reply,res.source!=='unavailable');
      else setPhase('idle');
    }catch(e){
      if(!alive.current)return;
      stop();setText(message);setMessages(m=>m.slice(0,-1));
      setStatus(e.status===422?tr('Check stock, costs and message length.','నిల్వ, ఖర్చులు సరిచూడండి.'):tr('Could not connect. Your draft is still here.','కనెక్షన్ లేదు. మీ వివరాలు ఇక్కడే ఉన్నాయి.'));
    }finally{if(alive.current)setBusy(false);}
  }
  useEffect(()=>{lastSend.current=send;});

  async function addFiles(e){
    stop();
    const files=Array.from(e.target.files||[]);e.target.value='';
    if(!files.length){setPendingLive(false);return;}
    if(files.length+photos.length>4){setStatus(tr('Choose up to four photos.','నాలుగు ఫోటోలు మాత్రమే.'));setPendingLive(false);return;}
    setBusy(true);setStatus('');
    try{
      const images=await Promise.all(files.map(f=>compress(f,840,.77)));
      if(images.some(x=>!x?.startsWith('data:image/jpeg;base64,')||x.length>750000))throw Error();
      if(alive.current){
        setPhotos([...photos,...images]);
        setSkipPhoto(true);
        if(pendingLive && !offline && stats?.ai_available){
          setLiveOpen(true);
        }
      }
    }catch{setStatus(tr('Try a smaller photo.','చిన్న ఫోటో ప్రయత్నించండి.'));}
    finally{if(alive.current){setBusy(false);setPendingLive(false);}}
  }
  function openLive(){
    stop();
    if(photos.length === 0){
      setPendingLive(true);
      setStatus(tr('Upload a craft photo first to start Gemini Live.','Gemini Live ప్రారంభించడానికి ముందుగా ఫోటో అప్‌లోడ్ చేయండి.'));
      input.current?.click();
      return;
    }
    setLiveOpen(true);
  }
  const source={guided:tr('Guided','గైడెడ్ మోడ్'),calculator:tr('Calculator','లెక్కలు'),records:tr('My studio','నా స్టూడియో'),gemini:'Gemini',unavailable:tr('Unavailable','అందుబాటులో లేదు')};
  const last=messages.at(-1);
  const active=phase==='listening'||phase==='speaking'||phase==='voice-wait';
  const ready=!!(draft.title.trim()||photos.length);
  return <dialog ref={panel} className="talk" aria-label="Studio assistant" onCancel={onClose}>
    <section>
      <header><AudioLines size={22}/><b>{liveOpen?tr('Gemini Live','జెమినీ లైవ్'):tr('Ask AI','AI ని అడగండి')}</b>
        <select disabled={busy} aria-label="Language" value={lang} onChange={e=>{stop();setLang(e.target.value);}}>
          {Object.entries({te:'తెలుగు',en:'English',hi:'हिन्दी',ta:'தமிழ்',bn:'বাংলা'}).map(([code,title])=><option key={code} value={code}>{title}</option>)}
        </select>
        <button aria-label="Close" onClick={()=>{stop();setLiveOpen(false);onClose();}}><X size={20}/></button>
      </header>
      <input type="file" multiple accept="image/*" hidden ref={input} onChange={addFiles}/>
      {liveOpen ? (
        <div className="p-3 overflow-y-auto flex-1 space-y-3">
          {photos[0] && (
            <div className="flex items-center gap-3 rounded-2xl border border-[#EADFCF] bg-white p-2.5">
              <img src={photos[0]} alt="Craft cover" className="h-14 w-14 rounded-xl object-cover shrink-0"/>
              <div className="min-w-0 flex-1 text-xs">
                <p className="font-bold text-[#2A1E17]">{tr('Photo ready','ఫోటో సిద్ధంగా ఉంది')}</p>
                <p className="text-[#6B5B51]">{tr('Tap Start Gemini Live below to talk about this piece.','క్రింద Start Gemini Live నొక్కి మాట్లాడండి.')}</p>
              </div>
            </div>
          )}
          <CatalogVoice
            language={lang}
            setLanguage={setLang}
            craft={craft}
            setCraft={applyCraft}
            costs={costs}
            setCosts={applyCosts}
            photo={photos[0] || ''}
            offline={offline}
            onBack={() => setLiveOpen(false)}
            onNext={() => setLiveOpen(false)}
            onGenerateDraft={() => { setLiveOpen(false); generate(); }}
          />
        </div>
      ) : needsPhotoFirst ? (
        <div className="flex-1 overflow-y-auto p-5 flex flex-col items-center justify-center text-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-[#F8EADC] border border-[#E5D5C5] flex items-center justify-center text-[#933D1E]">
            <Camera size={30}/>
          </div>
          <div className="space-y-1.5 max-w-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#933D1E]">
              {tr('Step 1 of 2','దశ 1 / 2')}
            </p>
            <h3 className="text-lg font-extrabold text-[#2A1E17]">
              {tr('Upload your craft photo first','ముందుగా మీ వస్తువు ఫోటో అప్‌లోడ్ చేయండి')}
            </h3>
            <p className="text-xs leading-relaxed text-[#6B5B51]">
              {tr(
                'Once you upload a photo, Gemini Live starts right away to ask about materials, craft details & costs.',
                'ఫోటో అప్‌లోడ్ చేసిన వెంటనే Gemini Live మీతో మాట్లాడి మెటీరియల్, వివరాలు & ఖర్చులు నింపుతుంది.'
              )}
            </p>
          </div>
          {status && <p role="status" className="text-xs font-semibold text-red-900">{status}</p>}
          <button
            type="button"
            disabled={busy}
            onClick={() => { setPendingLive(!offline && !!stats?.ai_available); input.current?.click(); }}
            className="w-full max-w-xs inline-flex items-center justify-center gap-2 rounded-2xl bg-[#933D1E] px-5 py-3.5 text-sm font-bold text-white shadow-md disabled:opacity-60"
          >
            <Camera size={18}/>
            {busy ? tr('Uploading…','అప్‌లోడ్ అవుతోంది…')
              : stats?.ai_available && !offline
                ? tr('Upload photo & start','ఫోటో అప్‌లోడ్ చేసి ప్రారంభించండి')
                : tr('Upload photo','ఫోటో అప్‌లోడ్ చేయండి')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setSkipPhoto(true)}
            className="text-xs font-bold text-[#6B5B51] underline underline-offset-4"
          >
            {tr('Skip photo · Chat or check orders','ఫోటో లేకుండా చాట్ / ఆర్డర్లు చూడండి')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => { stop(); classic(); }}
            className="text-[11px] font-semibold text-[#8C7B6E]"
          >
            {tr('Or use classic form','లేదా పాత ఫారం వాడండి')}
          </button>
        </div>
      ) : (
        <>
          <div className="talk-mode">
            {stats?.ai_available?<label><input type="checkbox" checked={cloud} disabled={busy} onChange={e=>{stop();setCloud(e.target.checked);}}/> {tr('Use Gemini for chat, draft and cover photo','చాట్, వివరాలు, మొదటి ఫోటో Geminiకి పంపండి')}</label>:tr('Guided mode · Listing, pricing and orders','గైడెడ్ మోడ్ · వివరాలు, ధర, ఆర్డర్లు')}
          </div>
          <div className="talk-log" ref={log} role="log" aria-live="polite">
            <p>{hello}</p>
            {messages.map((m,i)=><p key={i} className={m.role}>{m.text}{m.source && <small>{source[m.source]}</small>}</p>)}
            {busy&&<p>…</p>}
          </div>
          <div className="talk-tools">
            {stats?.ai_available && !offline && (
              <button disabled={busy} onClick={openLive} style={{background:'#933D1E',color:'#fff',borderColor:'#933D1E'}}>
                <AudioLines size={16}/> {tr('Gemini Live','లైవ్ వాయిస్')}
              </button>
            )}
            <button disabled={busy} onClick={()=>{setPendingLive(false);input.current?.click();}}><Camera size={17}/> {tr('Photo','ఫోటో')}</button>
            {[['Orders','ఆర్డర్లు'],['Price','ధర'],['Skip','స్కిప్']].map(([en,t])=><button disabled={busy} key={en} onClick={()=>send(tr(en,t))}>{tr(en,t)}</button>)}
          </div>
          {!!photos.length&&<div className="talk-pics">{photos.map((src,i)=><div key={i}>
            <button disabled={busy} aria-label={'Set cover '+(i+1)} onClick={()=>setPhotos([src,...photos.filter((_,j)=>i!==j)])}><img src={src} alt=""/></button>
            <button disabled={busy} aria-label={'Remove photo '+(i+1)} onClick={()=>setPhotos(photos.filter((_,j)=>i!==j))}>×</button>
          </div>)}<small>{tr('First is cover','మొదటిది కవర్')}</small></div>}
          <details className="talk-facts" open={(mode==='sell'&&messages.length===0)||undefined}>
            <summary onClick={stop}>{tr('Edit draft','వివరాలు మార్చండి')} · {draft.title||tr('New item','కొత్త వస్తువు')}</summary>
            <div>{fields.map(([k,en,t],i)=><label key={k}>{tr(en,t)}
              <input disabled={busy} value={draft[k]??''} type={i<3?'text':'number'} min={0} maxLength={[200,500,1200][i]} step={i===3?1:.01}
                onChange={e=>update({...draft,[k]:e.target.value})}/>
            </label>)}</div>
            <small>{tr('Entered cost','ఖర్చు')} ₹{cost.toFixed(2)} · +20% ₹{(cost*1.2).toFixed(2)}
            {Number(draft.price)>0 && ' · '+tr('Before fees','ఫీజులకు ముందు')+' ₹'+(Number(draft.price)-cost).toFixed(2)}</small>
          </details>
          <div className="talk-notice" role="status">{!valid?tr('Check stock and prices','నిల్వ, ధర చూడండి'):status || (phase==='listening'?tr('Listening…','వింటున్నాను…'):phase==='speaking'?tr('Tap mic to interrupt','ఆపడానికి మైక్ నొక్కండి'):tr('Voice continues until stopped.','ఆపేవరకు మైక్ కొనసాగుతుంది.'))}</div>
          <form onSubmit={e=>{e.preventDefault();send(text);}}>
            <button type="button" aria-label="Read reply" disabled={busy} onClick={()=>speak(last?.text||hello)}><Volume2 size={19}/></button>
            <input aria-label="Message" disabled={busy} maxLength={1000} value={text} onFocus={stop} onChange={e=>setText(e.target.value)} placeholder={tr('Ask or answer…','ఇక్కడ అడగండి…')}/>
            <button type="button" aria-label={active?'Stop voice':'Start voice'} disabled={(busy||!valid)&&!active} className={active?'record':''} onClick={()=>active?stop():listen()}>{active?<Square size={17}/>:<Mic size={20}/>}</button>
            <button aria-label="Send" disabled={!valid||!text.trim()||busy}><ArrowUp size={20}/></button>
          </form>
          <footer>
            <button disabled={busy} onClick={()=>{stop();classic();}}>{tr('Use form','ఫారం')}</button>
            <button disabled={busy||!ready||!valid} onClick={()=>{stop();generate();}}>{offline?tr('Offline draft','ఆఫ్‌లైన్ డ్రాఫ్ట్'):tr('Prepare draft','డ్రాఫ్ట్ తయారు చేయండి')}</button>
          </footer>
        </>
      )}
    </section>
  </dialog>;
}
