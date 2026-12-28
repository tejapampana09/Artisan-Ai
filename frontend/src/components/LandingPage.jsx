import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { getProducts } from '../api/index.js';
import { getLocalizedProductField } from '../utils/multilingual.js';
import DesktopLandingPage from './DesktopLandingPage';
import './landing.css';

const paths = [
  ['ARTISANS', 'The makers', 'Get to know the makers behind the work.', 2],
  ['CRAFT_MAP', 'Craft map', 'Discover traditions by region.', 6],
];

export default function LandingPage({ onSelectMode, onOpenAuth, user, onProduct }) {
  const isPhone = usePhoneLayout();
  const { language } = useLanguage();
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!isPhone) return;
    let active = true;
    getProducts({ status: 'PUBLISHED' }).then(data => {
      if (!Array.isArray(data)) throw new Error('Expected a product list');
      if (active) setItems(data.slice(0, 8));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt, isPhone]);

  if (!isPhone) {
    return <DesktopLandingPage onSelectMode={onSelectMode} onOpenAuth={onOpenAuth} user={user} />;
  }

  const links = <div className="loom-paths">{paths.map(([mode, label, detail, frame]) =>
    <button key={mode} onClick={() => onSelectMode(mode)}>
      <img src={`/craft-${frame}.webp`} alt=""/>
      <span><strong>{isPhone ? label : (mode === 'ARTISANS' ? 'Meet the artisans' : 'Explore the craft map')}</strong>{detail}</span>
      <ArrowUpRight size={21}/>
    </button>)}</div>;

  return <div className="craft-home">
    <section className="loom">
      <div className="loom-copy">
        <p className="loom-label">{isPhone ? 'Handcrafted in India' : 'Indian craft marketplace'}</p>
        <h1>Made by hand.<br/><em>Found by you.</em></h1>
        <p className="loom-intro">{isPhone ? 'Shop directly from India’s artisans.' : 'Shop textiles, pottery and jewellery directly from the artisans who make them.'}</p>
        <div className="loom-actions">
          <button onClick={() => onSelectMode('BUY')}>Shop crafts <ArrowRight size={17}/></button>
          <button onClick={() => onSelectMode('BECOME_ARTISAN')}>Sell your craft <ArrowUpRight size={17}/></button>
        </div>
      </div>
      {isPhone && links}
    </section>
    <div className="loom-content">
      {!isPhone && <><h2>Explore Indian craft</h2>{links}</>}
      <div className="loom-heading"><h2>{isPhone ? 'Marketplace' : 'From the marketplace'}</h2>
        <button onClick={() => onSelectMode('BUY')}>View all <ArrowRight size={16}/></button>
      </div>
      {failed ? <p role="alert">We couldn’t load the collection. <button className="underline" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Try again</button></p>
        : !items ? <p role="status">Loading crafts…</p>
        : !items.length ? <p>New pieces will appear here as artisans publish them.</p>
        : <div className="loom-products">{items.map(item => <button key={item.id} onClick={() => onProduct(item)}>
          <img alt="" loading="lazy" src={item.image_url || '/artisan-logo.png'}
            onError={e => { if (!e.currentTarget.src.endsWith('/artisan-logo.png')) e.currentTarget.src = '/artisan-logo.png'; }}/>
          <strong>{getLocalizedProductField(item, 'title', language)}</strong>
          ₹{Number(item.price).toLocaleString('en-IN')}
        </button>)}</div>}
    </div>
  </div>;
}
