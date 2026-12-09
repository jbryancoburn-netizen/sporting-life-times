/* Run the exact all-games margin sweep off the reader's UI thread. */
'use strict';
importScripts('mbb-retro.js?v=margin-scale-20261209','cbb-gamefile-movement.js?v=margin-scale-20261209');
self.onmessage=e=>{
 try{
  const value=self.SLTRetroMovement.computeScale(e.data,self.MBB_RETRO,(done,total)=>self.postMessage({kind:'progress',done,total}));
  self.postMessage({kind:'done',value});
 }catch(err){self.postMessage({kind:'error',message:String(err?.message||'Margin replay unavailable.')});}
};
