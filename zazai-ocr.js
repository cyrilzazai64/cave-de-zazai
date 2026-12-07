/* Cave de ZAZAI V1 - optional OCR extension. Does not modify inventory automatically. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const KEY = 'cave-v2-cyril';
  const style = document.createElement('style');
  style.textContent = '.zocr{background:#342c30;border:1px solid #8b6870;border-radius:12px;padding:13px;margin:12px 0;color:#f5eee7}.zocr button{margin:6px 4px 6px 0}.zocr p{font-size:13px;line-height:1.4}.zocr textarea{min-height:85px}.zocr .zstatus{color:#f1d5a2}.zocr strong{color:#f1d5a2}';
  document.head.append(style);
  let libPromise;
  function loadLibrary() {
    if (window.Tesseract) return Promise.resolve();
    if (!libPromise) libPromise = new Promise((resolve,reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('Impossible de charger le moteur OCR. Vérifie la connexion Internet.'));
      document.head.append(s);
    }).catch(e => {libPromise = null;throw e;});
    return libPromise;
  }
  function normalize(t) {return (t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
  function words(t) {return normalize(t).split(' ').filter(x=>x.length>=3&&!['chateau','domaine','grand','cru','classe','wine','vin','appellation','controlee','mis','bouteille'].includes(x));}
  function getWines() {try {return JSON.parse(localStorage.getItem(KEY)||'{}').wines||[];}catch{return [];}}
  function detectYear(text) {
    const years = [...text.matchAll(/\b(19\d{2}|20\d{2})\b/g)].map(m=>Number(m[1])).filter(y=>y>=1900&&y<=new Date().getFullYear()+1);
    return years[0]||null;
  }
  function rank(text) {
    const ocr=normalize(text),tokens=words(text),year=detectYear(text);
    return getWines().map(w=>{
      const name=normalize(w.name),titleWords=words(w.name);
      let score=titleWords.filter(x=>ocr.includes(x)).length*2;
      if(name.length>=5&&ocr.includes(name))score+=8;
      if(w.appellation&&ocr.includes(normalize(w.appellation)))score+=2;
      if(year&&Number(w.year)===year)score+=5;
      if(year&&Number(w.year)!==year)score-=6;
      if(!tokens.length)score=0;
      return {w,score};
    }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,8);
  }
  function makeUI(container,kind) {
    if(!container||container.querySelector('.zocr'))return;
    const box=document.createElement('div');box.className='zocr';
    const title=document.createElement('strong');title.textContent='📷 Reconnaissance de l’étiquette';
    const info=document.createElement('p');info.textContent='Photographie l’étiquette, puis vérifie le domaine et le millésime avant de valider. Aucune entrée ou sortie n’est enregistrée automatiquement.';
    const run=document.createElement('button');run.type='button';run.textContent='🔎 Lire l’étiquette';
    const status=document.createElement('p');status.className='zstatus';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const label=document.createElement('label');label.textContent='Texte reconnu (modifiable)';
    const text=document.createElement('textarea');text.rows=4;text.placeholder='Le texte reconnu apparaîtra ici.';label.append(text);
    const results=document.createElement('div');
    const retry=document.createElement('button');retry.type='button';retry.textContent='🔄 Rechercher dans ma cave';retry.className='secondary';
    box.append(title,info,run,status,label,retry,results);
    const input=$(kind==='move'?'movePhoto':'photo');
    async function recognize(){
      const file=input?.files?.[0];
      if(!file){status.textContent='Prends d’abord une photo dans le champ ci-dessus.';return;}
      if(!file.type.startsWith('image/')){status.textContent='Le fichier doit être une image.';return;}
      if(file.size>15e6){status.textContent='Photo trop volumineuse (maximum 15 Mo).';return;}
      run.disabled=true;status.textContent='Chargement du moteur de lecture…';
      let worker;
      try{
        await loadLibrary();
        worker=await window.Tesseract.createWorker('fra+eng',1,{logger:m=>{
          if(m.status==='recognizing text')status.textContent='Lecture de l’étiquette : '+Math.round((m.progress||0)*100)+' %';
        }});
        const out=await worker.recognize(file);
        text.value=(out.data.text||'').trim();
        status.textContent=text.value?'Texte extrait. Vérifie les propositions ci-dessous.':'Aucun texte reconnu. Essaie une photo plus nette, bien éclairée.';
        suggest();
      }catch(err){status.textContent='Reconnaissance indisponible : '+(err.message||'erreur de lecture')+'. Tu peux toujours saisir le vin manuellement.';}
      finally{if(worker)try{await worker.terminate();}catch{}run.disabled=false;}
    }
    function suggest(){
      results.replaceChildren();const value=text.value.trim();if(!value)return;
      const yr=detectYear(value), matches=rank(value);
      const summary=document.createElement('p');summary.textContent=yr?'Millésime détecté : '+yr:'Millésime non identifié avec certitude.';results.append(summary);
      if(kind==='add'){
        const b=document.createElement('button');b.type='button';b.textContent='Utiliser le texte pour un nouveau vin';
        b.addEventListener('click',()=>{
          const form=$('wineForm');
          if(!form)return;
          const lines=value.split(/\n/).map(x=>x.trim()).filter(Boolean);
          const likely=lines.find(x=>/[A-Za-zÀ-ÿ]{4}/.test(x)&&!/^\s*(19|20)\d\d\s*$/.test(x))||'';
          if(likely)form.elements.namedItem('name').value=likely.slice(0,120);
          if(yr)form.elements.namedItem('year').value=yr;
          status.textContent='Champs proposés. Corrige le nom, la cuvée et le millésime avant d’enregistrer.';
        });results.append(b);
      }
      if(matches.length){const p=document.createElement('p');p.textContent='Correspondances possibles dans ta cave :';results.append(p);}
      else{const p=document.createElement('p');p.textContent='Aucune correspondance fiable trouvée dans ton inventaire.';results.append(p);}
      matches.forEach(({w,score})=>{
        const b=document.createElement('button');b.type='button';b.className='secondary';
        b.textContent=`${w.name} ${w.year} · ${w.locations?.map(l=>'Étagère '+l.shelf).join(', ')||'sans emplacement'}`;
        b.addEventListener('click',()=>{
          if(kind==='move'){
            const search=$('moveSearch');search.value=w.name;search.dispatchEvent(new Event('input',{bubbles:true}));
            const select=$('moveWine');if([...select.options].some(o=>o.value===w.id)){select.value=w.id;select.dispatchEvent(new Event('change',{bubbles:true}));status.textContent='Vin présélectionné. Vérifie le millésime, l’étagère et la quantité avant de valider.';}
            else status.textContent='Vin introuvable dans la liste filtrée. Sélectionne-le manuellement.';
          }else{
            const form=$('wineForm');form.elements.namedItem('name').value=w.name;form.elements.namedItem('year').value=w.year;
            form.elements.namedItem('color').value=w.color;
            form.elements.namedItem('appellation').value=w.appellation||'';
            form.elements.namedItem('region').value=w.region||'';
            status.textContent='Référence préremplie. Vérifie et choisis la quantité et l’étagère avant d’enregistrer.';
          }
        });results.append(b);
      });
    }
    run.addEventListener('click',recognize);retry.addEventListener('click',suggest);
    container.append(box);
  }
  function init(){
    makeUI($('movePhoto')?.closest('section'),'move');
    makeUI($('photo')?.closest('section'),'add');
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
