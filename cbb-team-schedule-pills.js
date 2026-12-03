/* Add the same raw-logo watermark to both schedule renderers. */
(function(root){
 'use strict';
 const selector='#full-season-schedule .sched-matchup > .mbb-mark[data-watermark-art]';
 function add(crest){
  const capsule=crest.parentElement,art=crest.dataset.watermarkArt;
  if(capsule.querySelector('.sched-pill-watermark')||
     !/^(?:(?:\.\.\/|\.\/|\/)?assets\/|https:\/\/)/i.test(art)||/[<>"'\s]/.test(art))return;
  const doc=crest.ownerDocument,ghost=doc.createElement('span'),img=doc.createElement('img');
  ghost.className='sched-pill-watermark';ghost.setAttribute('aria-hidden','true');
  img.alt='';img.loading='lazy';img.decoding='async';img.addEventListener('load',()=>root.SLTBasketballScorebug?.cleanWatermark?.(img),{once:true});
  img.src=art;ghost.append(img);capsule.prepend(ghost);
 }
 const doc=root.document;
 if(!doc)return;
 function start(){
  doc.querySelectorAll(selector).forEach(add);
  new MutationObserver(entries=>{
   for(const entry of entries)for(const node of entry.addedNodes){
    if(node.nodeType!==1)continue;
    if(node.matches(selector))add(node);
    else node.querySelectorAll(selector).forEach(add);
   }
  }).observe(doc.body,{childList:true,subtree:true});
 }
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',start,{once:true});else start();
})(typeof window==='undefined'?globalThis:window);
