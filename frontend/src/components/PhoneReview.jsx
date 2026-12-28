import { useEffect, useRef } from 'react';
import { ArrowLeft, X } from 'lucide-react';

export default function PhoneReview({draft:d,lang,change,stock,setStock,photos,back,close,advanced,
  submit,offline,publishing,error,choice,setChoice}) {
  const panel=useRef(null);
  const tr=(en,te)=>lang==='te'?te:en;
  useEffect(()=>{panel.current.showModal();},[]);
  const title=d.title_en||d.title||'';
  const price=Number(d.suggested_price||0);
  const cost=['material_cost','labour_cost','packaging_cost','other_cost'].reduce((sum,key)=>sum+Number(d[key]||0),0);
  const floor=Number(d.min_fair_price||0);
  const money=v=>'₹'+v.toLocaleString('en-IN',{maximumFractionDigits:2});
  const enhanced=d.enhanced_image_url&&d.enhanced_image_url!==d.image_url;
  const cover=enhanced&&choice==='enhanced'?d.enhanced_image_url:d.image_url;
  const issue=offline&&photos.length?tr('Reconnect or use one photo for an offline draft.','ఆఫ్‌లైన్ డ్రాఫ్ట్ కోసం ఒక ఫోటో వాడండి.'):
    title.trim().length<2?tr('Enter a product name.','వస్తువు పేరు ఇవ్వండి.'):
    !/^\d{1,6}$/.test(stock)?tr('Enter the number available. Zero is allowed.','ఎన్ని అందుబాటులో ఉన్నాయో చెప్పండి. సున్నా కూడా ఇవ్వచ్చు.'):
    !/^\d+(\.\d{1,2})?$/.test(String(d.suggested_price))||price<=0?tr('Enter your price.','అమ్మకం ధర ఇవ్వండి.'):
    price<floor?tr('Minimum price','కనీస ధర')+' '+money(floor):'';
  return <dialog ref={panel} className="talk" aria-label="Review listing" onCancel={e=>{e.preventDefault();if(!publishing)back();}}>
    <section>
      <header>
        <button disabled={publishing} onClick={back} aria-label="Back to conversation"><ArrowLeft size={20}/></button>
        <b>{tr('Check your listing','వివరాలు సరిచూడండి')}</b>
        <button disabled={publishing} onClick={close} aria-label="Close"><X size={20}/></button>
      </header>
      <div className="talk-mode">{d.is_live_ai?tr('AI draft · Verify every detail','AI డ్రాఫ్ట్ · వివరాలు తనిఖీ చేయండి'):tr('Manual draft · Check before sending','మాన్యువల్ డ్రాఫ్ట్ · పంపే ముందు చూసుకోండి')}</div>
      <fieldset className="check-listing" disabled={publishing}>
        {cover&&<div className="check-cover">
          <img src={cover} alt={tr('Cover photo','మొదటి ఫోటో')}/>
          {photos.map((src,i)=><img key={i} src={src} alt={'Photo '+(i+2)}/>)}
        </div>}
        {enhanced&&<label className="check-enhance">
          <input type="checkbox" checked={choice==='enhanced'} onChange={e=>setChoice(e.target.checked?'enhanced':'original')}/>
          {tr('Use enhanced cover','మెరుగుపరిచిన ఫోటో వాడండి')}
        </label>}
        <label>{tr('Product name','వస్తువు పేరు')}
          <input maxLength={255} value={title} onChange={e=>change('title',e.target.value)}/>
        </label>
        <div className="check-row">
          <label>{tr('Available stock','అందుబాటులో ఉన్నవి')}
            <input aria-label="Available stock" inputMode="numeric" maxLength={6} value={stock} onChange={e=>setStock(e.target.value)}/>
          </label>
          <label>{tr('Price per item ₹','ఒక్కటి ధర ₹')}
            <input inputMode="decimal" value={d.suggested_price??''} onChange={e=>change('suggested_price',e.target.value)}/>
          </label>
        </div>
        {cost>0&&<div className="check-cost">
          <div>{tr('Entered cost','ఖర్చు')} <b>{money(cost)}</b></div>
          {floor>0&&<div>{tr('Minimum price','కనీస ధర')} <b>{money(floor)}</b></div>}
          {price>0&&<div>{tr('Before fees','ఫీజులకు ముందు మిగిలేది')} <b>{money(price-cost)}</b></div>}
        </div>}
        <details>
          <summary>{tr('Materials, description and story','పదార్థాలు, వివరణ, కథ')}</summary>
          {[['category','Category','రకం'],['materials','Materials','పదార్థాలు'],['description','Description','వివరణ'],['craft_story','Story','కథ']].map(([key,en,te])=>
            <label key={key}>{tr(en,te)}<textarea rows={key==='category'?1:3} value={d[key+'_en']||d[key]||''} onChange={e=>change(key,e.target.value)}/></label>)}
        </details>
        <button className="check-more" onClick={advanced}>{tr('Photo tools, translations and pricing details','ఫోటో, అనువాదం, ధర వివరాలు')}</button>
      </fieldset>
      <div role="status" className="talk-notice">{issue||error||(offline?tr('Save on this device.','ఈ ఫోన్‌లో సేవ్ చేయండి.'):tr('An admin reviews this before it goes public.','అడ్మిన్ ఆమోదించిన తర్వాతే అందరికీ కనిపిస్తుంది.'))}</div>
      <footer><button disabled={publishing||!!issue} onClick={submit}>{publishing?'…':offline?tr('Save offline','ఆఫ్‌లైన్‌లో సేవ్ చేయండి'):tr('Submit for Admin Approval','ఆమోదం కోసం పంపండి')}</button></footer>
    </section>
  </dialog>;
}
