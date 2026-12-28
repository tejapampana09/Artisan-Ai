import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowUpRight, AudioLines, Camera, CircleUserRound, Globe, IndianRupee, LogOut, Package, ShoppingBag, Store } from 'lucide-react';
import { apiRequest } from '../api/client';
import './studio.css';

export function useSummary() {
  const [data,setData] = useState(null);
  useEffect(()=>{
    let active=true;
    const refresh=()=>apiRequest('/ai/studio-summary',{domain:'STUDIO'})
      .then(v=>{if(active)setData(v);}).catch(()=>{if(active)setData(false);});
    refresh();
    window.addEventListener('focus',refresh);
    return ()=>{active=false;window.removeEventListener('focus',refresh);};
  },[]);
  return data;
}

export default function PhoneStudio({user,tab,go,open,language,changeLanguage,logout}) {
  const stats=useSummary();
  const tr=(en,te)=>language==='te'?te:en;
  const money=n=>'₹'+Number(n).toLocaleString('en-IN');
  const home=tab==='DASHBOARD';
  const items=[
    [Camera,tr('Sell product','వస్తువు అమ్మండి'),()=>open('sell')],
    [ShoppingBag,tr('My orders','నా ఆర్డర్లు'),()=>go('ORDERS')],
    [Package,tr('My products','నా వస్తువులు'),()=>go('PRODUCTS')],
    [IndianRupee,tr('My earnings','నా ఆదాయం'),()=>go('EARNINGS')],
  ];
  return <section className="studio-phone">
    <div className="studio-top">
      {home?<Store size={23}/>:<button onClick={()=>go('DASHBOARD')} aria-label="Back to studio"><ArrowLeft size={20}/></button>}
      <strong>{tr('My studio','నా స్టూడియో')}</strong>
      <button aria-label="Language" onClick={changeLanguage}><Globe size={19}/></button>
      <button aria-label="Studio profile" onClick={()=>go('PROFILE')}><CircleUserRound size={21}/></button>
      <button aria-label="Sign out" onClick={logout}><LogOut size={18}/></button>
    </div>
    {home && <>
      <h1>{tr('Hello','నమస్కారం')}, {user.name?.split(' ')[0]}</h1>
      <button className="studio-hero" onClick={()=>open('ask')}>
        <span><AudioLines size={28}/></span>
        <strong>{tr('Ask AI','AI ని అడగండి')}</strong>
        <small>{tr('Speak about your craft, prices or orders.','మీ వస్తువు, ధర లేదా ఆర్డర్ల గురించి మాట్లాడండి.')}</small>
        <ArrowUpRight size={21}/>
      </button>
      <div className="studio-grid">{items.map(([Icon,label,action],i)=>
        <button key={label} onClick={action}><Icon size={23}/><strong>{label}</strong>
          {i===1 && !!stats && <small>{stats.open_orders} {tr('open','పెండింగ్')}</small>}
        </button>)}</div>
      <details><summary>{tr('More studio tools','ఇతర సదుపాయాలు')}</summary>
        {Object.entries({PRICING:'Smart pricing',INSIGHTS:'Market research',PASSPORT:'Craft passport',SYNC_STATUS:'Offline drafts',CHANNELS:'Sales channels',ANALYTICS:'Analytics'}).map(([key,title])=>
          <button key={key} onClick={()=>go(key)}>{title} <ArrowUpRight size={16}/></button>)}
      </details>
    </>}
    {tab==='EARNINGS' && <div className="studio-earn"><h1>{tr('My earnings','నా ఆదాయం')}</h1>
      {stats===null?'…':!stats?tr('Connect to refresh sales.','అమ్మకాల కోసం ఇంటర్నెట్ కనెక్ట్ చేయండి.'):
        <>
          <p>{tr('Delivered sales','డెలివరీ అయిన అమ్మకాలు')} <b>{money(stats.sales)}</b></p>
          <p>{tr('Delivered orders','డెలివరీ అయినవి')} <b>{stats.delivered}</b></p>
          <p>{tr('Open orders','పూర్తి కావాల్సినవి')} <b>{stats.open_orders}</b></p>
          <p>{tr('Estimated profit','అంచనా లాభం')} <b>{stats.estimated_profit==null?'—':money(stats.estimated_profit)}</b></p>
          <small>{stats.missing_costs>0 ? tr('Missing costs prevent a profit estimate.','కొన్ని ఖర్చులు నమోదు కాలేదు.') : tr('Uses current product costs, before fees.','ప్రస్తుత ఖర్చులతో, ఫీజులకు ముందు లాభం.')} {tr('Excludes refunds. This is not a payout balance.','రిఫండ్లు మినహాయించాం. ఇది చెల్లింపు బ్యాలెన్స్ కాదు.')}</small>
        </>}
    </div>}
  </section>;
}
