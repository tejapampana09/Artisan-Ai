import { useEffect, useState } from 'react';
import { ScanSearch } from 'lucide-react';

// Compare downsampled colours and edges in the browser. The query never leaves this tab.
async function signature(url) {
  const image=new Image();
  image.crossOrigin='anonymous';
  image.src=url;
  await image.decode();
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=12;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0,12,12);
  const pixels=ctx.getImageData(0,0,12,12).data;
  const v=[];
  for(let i=0;i<pixels.length;i+=4) {
    for(let j=i;j<i+3;j++) {
      v.push(pixels[j], i>=48?Math.abs(pixels[j]-pixels[j-48]):0, i%48?Math.abs(pixels[j]-pixels[j-4]):0);
    }
  }
  return v;
}

export default function PhotoMatch({products,open,language}) {
  const [file,setFile]=useState(null);
  const [matches,setMatches]=useState([]);
  const [busy,setBusy]=useState(false);
  const tr=(en,te)=>language==='te'?te:en;
  useEffect(()=>{
    if(!file)return;
    let cancelled=false;
    const url=URL.createObjectURL(file);
    async function compare() {
      setBusy(true);
      const scores=[];
      try{
        const query=await signature(url);
        for(let i=0;i<products.length&&!cancelled;i+=4){
          await Promise.all(products.slice(i,i+4).map(async p=>{
            const src=p.enhanced_image_url||p.image_url;
            if(!src||p.status!=='PUBLISHED')return;
            try{
              const sample=await signature(src);
              scores.push([query.reduce((a,n,j)=>a+(n-sample[j])**2,0),p]);
            }catch{/* Skip inaccessible or cross-origin images. */}
          }));
        }
      }catch{/* A non-decodable query gives an empty result. */}
      if(!cancelled){
        setMatches(scores.sort((a,b)=>a[0]-b[0]).slice(0,4).map(row=>row[1]));
        setBusy(false);
      }
    }
    compare();
    return ()=>{cancelled=true;URL.revokeObjectURL(url);};
  },[products,file]);
  return <div>
    <label className="inline-flex gap-2 items-center bg-white rounded-full border border-stone-200 px-4 py-3 text-sm">
      <ScanSearch size={18}/>{tr('Search by photo','ఫోటోతో వెతకండి')}
      <input type="file" className="sr-only" accept="image/*" onChange={e=>{setFile(e.target.files?.[0]);e.target.value='';}}/>
    </label>
    {file && <div className="mt-3 space-y-2">
      <button className="underline text-sm" onClick={()=>setFile(null)}>{tr('Clear photo','ఫోటో తొలగించు')}</button>
      <p className="text-xs" role="status">{busy?'…':matches.length?tr('Closest colours and patterns in these results','ఈ ఫలితాల్లో దగ్గరి రంగులు, నమూనాలు'):tr('No readable photos to compare.','పోల్చడానికి ఫోటోలు లేవు.')}</p>
      {!busy&&<div className="grid grid-cols-2 gap-2">{matches.map(p=><button key={p.id} className="text-left text-xs" onClick={()=>open(p)}>
        <img className="rounded-xl w-full h-28 object-cover" src={p.enhanced_image_url||p.image_url} alt=""/>{p.title}
      </button>)}</div>}
    </div>}
  </div>;
}
