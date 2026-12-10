(() => {
  'use strict';
  const main = document.querySelector('#records');
  const qs = new URLSearchParams(location.search);
  const BASE = 'data/politics-legislation/119/';
  const GPO = 'https://www.govinfo.gov';
  // Editorial links are independent of the official publication archive.
  const sourcesURL = 'data/politics-legislative-sources-119.json';
  const sourceGroups = [
    ['record', 'Official source documents'],
    ['statement', 'Original statements from officials'],
    ['reporting', 'Independent reporting']
  ];
  const kinds = {hr:'H.R.',s:'S.',hjres:'H.J.Res.',sjres:'S.J.Res.',hconres:'H.Con.Res.',sconres:'S.Con.Res.',hres:'H.Res.',sres:'S.Res.'};
  const patterns = {hr:'house-bill',s:'senate-bill',hjres:'house-joint-resolution',sjres:'senate-joint-resolution',hconres:'house-concurrent-resolution',sconres:'senate-concurrent-resolution',hres:'house-resolution',sres:'senate-resolution'};
  const get = async name => {
    const response = await fetch(BASE+name+'.json', {cache:'no-cache'});
    if (!response.ok) throw Error('Record index unavailable');
    return response.json();
  };
  const validBill = key => /^\d{2,3}-(?:hr|s|hjres|sjres|hconres|sconres|hres|sres)-[1-9]\d{0,5}$/.test(key);
  const validLaw = key => /^119-(?:private-)?[1-9]\d{0,4}$/.test(key);
  const validMember = key => /^[A-Z][0-9]{6}$/.test(key);
  const validExt = raw => {
    try {
      const u = new URL(raw);
      return u.protocol==='https:' && !u.username && !u.password && !u.port &&
        ['www.govinfo.gov','www.congress.gov','clerk.house.gov','www.senate.gov','senate.gov','www.cbo.gov',
        'cbo.gov','www.archives.gov','bioguide.congress.gov'].includes(u.hostname) ? u.href : '';
    } catch { return ''; }
  };
  const clean = s => String(s ?? '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const numberKey = s => String(s).toLowerCase().replace(/[.\s-]+/g,'');
  const chamber = key => key.split('-')[1]?.startsWith('h') ? 'House' : 'Senate';
  const caption = key => {
    const [, k, n] = key.split('-');
    return (kinds[k] || '')+' '+n;
  };
  const lawCaption = key => key.includes('private') ? 'Private Law '+key.replace('-private-','-') : 'Public Law '+key;
  const billHref = key => 'politics-legislation.html?bill='+encodeURIComponent(key);
  const lawHref = key => 'politics-legislation.html?law='+encodeURIComponent(key);
  const memberHref = key => 'politics-members.html?member='+encodeURIComponent(key);
  const externalBill = key => {
    const [congress,k,n] = key.split('-');
    const term=Number(congress), suffix=(term%100>=11&&term%100<=13)?'th':({1:'st',2:'nd',3:'rd'}[term%10]||'th');
    return 'https://www.congress.gov/bill/'+term+suffix+'-congress/'+patterns[k]+'/'+n;
  };
  const niceDate = raw => /^\d{4}-\d\d-\d\d$/.test(raw || '') ? new Intl.DateTimeFormat('en-US',{
    month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(raw+'T12:00:00Z')) : '';
  const nfmt = n => new Intl.NumberFormat('en-US').format(n||0);
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className=cls;
    if (text!=null) node.textContent=text;
    return node;
  }
  function link(href,label,cls='') {
    const node=el('a',cls,label);
    if (/^https:/i.test(href)) {
      const safe=validExt(href);
      if(!safe) return el('span',cls,label);
      node.href=safe; node.target='_blank'; node.rel='noopener noreferrer';
    } else if (/^(?:politics(?:-[a-z-]+)?\.html|#)[?a-z0-9_=&%-]*$/i.test(href)) {
      node.href=href;
    } else {
      return el('span',cls,label);
    }
    return node;
  }
  function add(hero,heading,desc,badges=[]) {
    const box=el('section','record-hero');
    box.append(el('p','kicker',hero),el('h1','',heading));
    if(desc) box.append(el('p','',desc));
    if (badges.length) {
      const metrics=el('div','metrics');
      badges.forEach(x=>metrics.append(el('span','',x)));
      box.append(metrics);
    }
    main.append(box);
    document.title=heading+' | Political Life and Times';
    return box;
  }
  function bread(){
    const line=el('p','path');
    line.append(link('politics-legislation.html','← Bills & Laws'));
    main.append(line);
  }
  function section(id, title, note='') {
    const box=el('section','record-section');
    box.id=id;
    box.append(el('h2','',title));
    if(note)box.append(el('p','muted',note));
    main.append(box);
    return box;
  }
  function jump(items) {
    const nav=el('nav','jump');nav.setAttribute('aria-label','Jump to documents');
    items.forEach(([id,label])=>nav.append(link('#'+id,label,'record-button')));
    return nav;
  }
  function sourceButtons(box, items) {
    const area=el('div','record-links');
    items.forEach(([href,label,primary])=>area.append(link(href,label,'record-button'+(primary?' primary':''))));
    box.append(area);
  }
  function group(box, items, render) {
    const ul=el('ul','record-list');
    for(const item of items) {const li=el('li');render(li,item);ul.append(li);}
    box.append(ul);
    return ul;
  }
  function pkgLinks(pkg, choice) {
    if (!/^(?:BILLS-119[a-z]+[1-9]\d*[a-z][a-z0-9]*|PLAW-119(?:pub|pvt)l[1-9]\d*)$/.test(pkg))return [];
    const root=GPO+'/content/pkg/'+pkg;
    if(choice && pkg.startsWith('PLAW-119')){
      const law=pkg.slice('PLAW-119'.length);
      return [['https://www.congress.gov/119/plaws/'+law+'/'+pkg+'.pdf','Read full law PDF',true],
              [root+'/pdf/'+pkg+'.pdf','GovInfo PDF',false],
              [root+'/html/'+pkg+'.htm','GovInfo full text',false],
              [GPO+'/app/details/'+pkg,'GovInfo record',false]];
    }
    return [[root+'/pdf/'+pkg+'.pdf',choice ? 'Read full law PDF' : 'PDF',choice],
            [root+'/html/'+pkg+'.htm',choice ? 'Read full law text' : 'Full text',false],
            [GPO+'/app/details/'+pkg,choice ? 'GovInfo record' : 'GovInfo',false]];
  }
  const memberLink=(id,name)=>{
    const group=el('span');
    if(!validMember(id)){group.textContent=name;return group;}
    group.append(link(memberHref(id),name||id),document.createTextNode(' · '),
      link('https://bioguide.congress.gov/search/bio/'+id,'Official biography','doc-meta'));
    return group;
  };
  const displayAction=row=>row?.[0] ? (niceDate(row[0]) || row[0]) : '';
  async function addRecentRollCalls(box,key,publishedActions){
    try{
      const response=await fetch("data/politics-member-records.json",{cache:"no-cache",signal:AbortSignal.timeout(10000)});
      if(!response.ok)return;
      const source=await response.json();
      if(source.schema!==1 || source.congress!==119)return;
      const already=new Set(publishedActions.flatMap(row=>row[2].map(([name,number])=>name.toLowerCase()+"-"+Number(number))));
      const paths={
        house:/^https:\/\/clerk\.house\.gov\/Votes\/\d+$/,
        senate:/^https:\/\/www\.senate\.gov\/legislative\/LIS\/roll_call_votes\/vote\d+\/vote_\d+_\d+_\d+\.htm$/
      };
      const rows=Object.entries(paths).flatMap(([name,path])=>(source.votes?.[name]??[])
        .filter(v=>v.bill===key && Number.isInteger(v.number) && niceDate(v.day) &&
          !already.has(name+"-"+v.number) && path.test(v.url))
        .map(v=>({...v,room:name==="house"?"House":"Senate"})))
        .sort((a,b)=>b.day.localeCompare(a.day)||b.number-a.number);
      if(!rows.length)return;
      const recent=el("div","record-section");
      recent.setAttribute("aria-label","Other official roll calls");
      recent.append(el("h3","","Recent official roll calls"),
        el("p","muted","From the chamber’s vote records. These can post before the bill’s action history updates."));
      group(recent,rows,(li,row)=>{
        li.append(el("span","doc-meta",niceDate(row.day)+" · "+row.room),
          el("p","",[row.question,row.result].filter(Boolean).join(" · ")));
        sourceButtons(li,[[row.url,row.room+" roll call "+row.number,true]]);
      });
      box.insertBefore(recent,box.querySelector(".timeline"));
    }catch{}
  }

  async function readRelatedSources(key) {
    try {
      const response=await fetch(sourcesURL,{cache:'no-cache',signal:AbortSignal.timeout(5000)});
      if(!response.ok)return [];
      const data=await response.json();
      if(data?.schema!==1 || data.congress!==119 || !validBill(key) ||
        !data.measures || !Object.hasOwn(data.measures,key) || !Array.isArray(data.measures[key]))return [];
      const seen=new Set();
      return data.measures[key].flatMap(entry=>{
        if(!entry || !sourceGroups.some(([kind])=>kind===entry.kind) ||
          typeof entry.title!=='string' || !entry.title.trim() ||
          typeof entry.source!=='string' || !entry.source.trim() ||
          typeof entry.date!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date))return [];
        try{
          if(new Date(entry.date+'T12:00:00Z').toISOString().slice(0,10)!==entry.date)return [];
          const url=new URL(entry.url);
          if(url.protocol!=='https:' || url.username || url.password || url.port || url.pathname==='/')return [];
          const government=/\.(?:gov|mil)$/.test(url.hostname);
          if((entry.kind==='reporting')===government || seen.has(url.href))return [];
          seen.add(url.href);
          return [{...entry,url:url.href}];
        }catch{return [];}
      }).sort((a,b)=>b.date.localeCompare(a.date)||a.title.localeCompare(b.title));
    }catch{return [];}
  }
  function renderRelatedSources(rows, originLabel='') {
    if (!rows.length) return;
    const box=section('source-library','Source library',
      originLabel ? 'Original documents and coverage for this law and its originating bill, '+originLabel+'.' :
      'Original documents, first-hand statements and reporting on this measure. Reporting does not change the official legislative record.');
    for(const [kind,label] of sourceGroups) {
      const selected=rows.filter(row=>row.kind===kind);
      if(!selected.length)continue;
      const part=el('section','source-group');
      part.setAttribute('aria-label',label);
      part.append(el('h3','',label));
      group(part,selected,(li,row)=>{
        const a=el('a','',row.title);
        a.href=row.url;a.target='_blank';a.rel='noopener noreferrer';
        const meta=el('p','doc-meta',[row.source,niceDate(row.date),
          typeof row.stage==='string'?row.stage:'',
          row.subscription===true?'Subscription may be required':''].filter(Boolean).join(' · '));
        li.append(a,meta);
      });
      box.append(part);
    }
  }
  async function cachedOfficialSummary(key) {
    try {
      const res=await fetch('data/politics-legislative-official-summaries.json',{cache:'no-cache',signal:AbortSignal.timeout(4000)});
      if(!res.ok)return null;
      const doc=await res.json();
      return doc.schema===1?(doc.measures?.[key]??null):null;
    } catch { return null; }
  }
  function renderOfficialSummary(box,key,summary,latestDate) {
    const paragraphs=Array.isArray(summary?.paragraphs)?
      summary.paragraphs.filter(p=>typeof p==='string'&&p.trim()):[];
    if(paragraphs.length) {
      box.append(el('p','doc-meta','Congressional Research Service · '+String(summary.stage||'Published summary')+
        (niceDate(summary.date)?' · '+niceDate(summary.date):'')));
      if(niceDate(latestDate)&&niceDate(summary.date)&&latestDate>summary.date)
        box.append(el('p','muted','This summary may describe an earlier version. Compare its date and stage with the latest official action and text.'));
      box.append(el('p','',paragraphs[0]));
      if(paragraphs.length>1) {
        const more=el('details');
        more.append(el('summary','','Read the rest of the official summary'));
        for(const paragraph of paragraphs.slice(1))more.append(el('p','',paragraph));
        box.append(more);
      }
    } else {
      box.append(el('p','muted','No Congressional Research Service summary is in this snapshot. Check Congress.gov for any publication since the last refresh.'));
    }
    sourceButtons(box,[[externalBill(key)+'/summary','Official summary on Congress.gov',true],[externalBill(key)+'/text','Full bill text on Congress.gov'],['#texts','Full text versions on this page']]);
  }
  function officialExternalBill(key) {
    bread();
    add('Official records · '+key.split('-')[0]+'th Congress',caption(key),
        'This measure is outside the local 119th Congress archive. Congress.gov has the original bill file and its published summary, where available.');
    const box=section('official-summary','Official summary & full text');
    sourceButtons(box,[[externalBill(key)+'/summary','Official summary on Congress.gov',true],[externalBill(key)+'/text','Full bill text on Congress.gov'],
      [externalBill(key)+'/all-actions','Official actions & votes']]);
  }
  async function billFile(key,index) {
    if(!validBill(key)) throw Error('Unrecognized bill number');
    const [term,kind,num]=key.split('-');
    if(term!=='119'){officialExternalBill(key);return;}
    const sourceLoad=readRelatedSources(key);
    let data;
    try{data=(await get('bill-'+kind+'-'+Math.floor((Number(num)-1)/(index?.block||250))))[key];}
    catch{throw Error('Bill not in the downloaded index', {cause:key});}
    if(!data) throw Error('Bill not in the downloaded index', {cause:key});
    bread();
    add(caption(key)+' · 119th Congress',data.title,'',[chamber(key)+' origin',data.introduced?'Introduced '+niceDate(data.introduced):'Introduction date not indexed',
        data.laws.length?'Enactment recorded':'Bill or resolution',nfmt(data.versions.length)+' published text versions']);
    const jumps = [['official-summary','Official summary'],['texts','Full text'],['actions','Actions & votes'],['sponsors','Sponsorship']];
    if(data.amendments.length||data.reports.length||data.estimates.length||data.related.length) jumps.push(['supporting','Supporting documents']);
    const jumpNav=jump(jumps);
    main.append(jumpNav);
    const summaryBox=section('official-summary','Official bill summary');
    renderOfficialSummary(summaryBox,key,data.summary ?? await cachedOfficialSummary(key),data.latest?.[0]);
    const docs=section('texts','Published text versions','Each link opens the complete government-issued document. An enrolled bill is not the same document as the signed law.');
    for(const [law] of data.laws) if(validLaw(law)){
      const row=index.laws[law];
      sourceButtons(docs,[[lawHref(law),row?.[0]===key?'Open '+lawCaption(law):'Verify '+lawCaption(law),true]]);
    }
    if(data.versions.length) group(docs,data.versions,(li,[pkg,label,date])=>{
      li.append(el('h3','',label||pkg));
      if(date)li.append(el('span','doc-meta',niceDate(date)));
      const version = new RegExp('^BILLS-119'+kind+num+'([a-z][a-z0-9]*)$').exec(pkg)?.[1];
      if(!version)return;
      const congressPDF='https://www.congress.gov/119/bills/'+kind+num+'/'+pkg+'.pdf';
      sourceButtons(li,[[congressPDF,'Congress.gov PDF',true],
        [externalBill(key)+'/text/'+version,'Congress.gov full text'],
        ...pkgLinks(pkg).map(([url,label])=>[url,label==='GovInfo'?'GovInfo record':'GovInfo '+label]),
        [GPO+'/content/pkg/'+pkg+'/xml/'+pkg+'.xml','GovInfo XML']]);
    }); else docs.append(el('p','muted','No full text version in the GovInfo snapshot. Check the bill’s official text list below.'));
    sourceButtons(docs,[[externalBill(key)+'/text','Official Congress.gov text list'],[data.url,'Official bill record']]);
    const actions=section('actions','Official actions & roll calls',
      'Action wording comes from the official bill record. Roll-call links open the chamber’s original vote record.');
    const list=group(actions,data.actions,(li,[date,title,votes])=>{
      li.append(el('span','doc-meta',niceDate(date)),el('p','',title));
      if(votes.length) sourceButtons(li,votes.map(([ch,no,url])=>[url,ch+' roll call '+no]));
    });
    list.classList.add('timeline');
    void addRecentRollCalls(actions,key,data.actions);
    if (!data.actions.length) actions.append(el('p','muted','No actions in this snapshot.'));
    sourceButtons(actions,[[externalBill(key)+'/all-actions','Congress.gov: all actions']]);
    const people=section('sponsors','Sponsors & cosponsors');
    group(people,data.sponsor,(li,[id,name])=>li.append(el('span','tag','Sponsor'),document.createTextNode(' '),memberLink(id,name)));
    if(data.cosponsors.length) {
      const folds=el('details');folds.append(el('summary','',nfmt(data.cosponsors.length)+' recorded cosponsor entries'));
      group(folds,data.cosponsors,(li,[id,name,date,withdrawal])=>{
        li.append(memberLink(id,name),el('span','doc-meta',(date?' · Joined '+niceDate(date):'')+(withdrawal?' · Withdrawn '+niceDate(withdrawal):'')));
      });
      people.append(folds);
    }
    if(data.committees.length)people.append(el('p','muted','Committees in the official record: '+data.committees.join(' · ')));
    sourceButtons(people,[[externalBill(key)+'/cosponsors','Official cosponsor history'],[externalBill(key)+'/committees','Official committee record']]);
    if(data.amendments.length||data.reports.length||data.estimates.length||data.related.length){
      const refs=section('supporting','Supporting documents');
      if(data.reports.length) group(refs,data.reports,(li,[title,url])=>li.append(link(url,title+' · full report')));
      if(data.estimates.length) group(refs,data.estimates,(li,[title,url,date])=>li.append(link(url,title||'Congressional Budget Office document'),el('span','doc-meta',date?' · '+niceDate(date):'')));
      if(data.amendments.length){
        const folds=el('details');folds.append(el('summary','',nfmt(data.amendments.length)+' recorded amendments'));
        group(folds,data.amendments,(li,[type,n,title,date])=>{
          const senate=type==='SAMDT';const label=(senate?'S.Amdt. ':'H.Amdt. ')+n;
          if(/^\d+$/.test(n)) li.append(link('https://www.congress.gov/amendment/119th-congress/'+(senate?'senate':'house')+'-amendment/'+n+'/text',label+' · full text'));
          if(title) li.append(el('p','',title));
          if(date) li.append(el('span','doc-meta',niceDate(date)));
        });
        refs.append(folds);
      }
      if(data.related.length){
        const folds=el('details');folds.append(el('summary','',nfmt(data.related.length)+' officially linked measures'));
        group(folds,data.related,(li,[id,title,reln])=>{
          if(validBill(id))li.append(link(billHref(id),caption(id)+(title?' · '+title:'')),el('p','doc-meta',reln));
        });
        refs.append(folds);
      }
    }
    const sources=await sourceLoad;
    if(sources.length){
      jumpNav.append(link('#source-library','Source library','record-button'));
      renderRelatedSources(sources);
    }
  }
  async function lawFile(key,index) {
    if(!validLaw(key)||!Object.hasOwn(index.laws,key))throw Error('Law not in the downloaded index');
    const [measure,title,date,pkg,category]=index.laws[key];
    const sourceLoad=readRelatedSources(measure);
    bread();
    add(lawCaption(key)+' · 119th Congress',title||lawCaption(key),
      date?'Enacted '+niceDate(date):'', [category==='priv'?'Private law':'Public law',pkg?'Published slip law':'Slip law not verified in GovInfo']);
    const doc=section('law-text','Read the enacted law',
      'This is the published law as enacted, not a proposed bill or a consolidated edition of the U.S. Code.');
    if(pkg)sourceButtons(doc,pkgLinks(pkg,true));
    else {
      doc.append(el('p','muted','Congress lists an enactment, but the GovInfo slip law was not in the checked publication index. The bill file still links its official legislative documents.'));
      sourceButtons(doc,[['https://www.archives.gov/federal-register/laws/current.html','Official laws register']]);
    }
    const trace=section('law-history','Legislative record');
    if(validBill(measure)){
      trace.append(el('p','',caption(measure)+' is identified as the originating measure.'));
      sourceButtons(trace,[[billHref(measure),'Open bill file, actions & votes',true],[externalBill(measure)+'/text','Congress.gov versions'],[externalBill(measure)+'/all-actions','Congress.gov actions']]);
    } else trace.append(el('p','muted','The slip law is verified. No originating bill is linked in this snapshot.'));
    const sources=await sourceLoad;
    if(sources.length){
      main.insertBefore(jump([['law-text','Full law text'],['law-history','Legislative record'],['source-library','Source library']]),doc);
      renderRelatedSources(sources,caption(measure));
    }
  }
  async function directory(index) {
    const member=validMember(qs.get('member')||'')?qs.get('member'):'';
    const requested=qs.get('view');
    const idx=await Promise.all([get('house'),get('senate'),member?get('member-'+member[0]).catch(()=>({})):null]);
    const memberRows=member ? (idx[2][member]||{}) : null;
    const all=idx[0].concat(idx[1]);
    const rows=member ? all.filter(x=>Object.hasOwn(memberRows,x[0])) : all;
    const lawEntries=Object.entries(index.laws).filter(([,v])=>!member || (v[0]&&memberRows[v[0]]));
    add(member?'Congressional member file · '+member:'Congressional records · 119th Congress',
       member?'Bills & resolutions for this member':'Bills & Laws',
       member?'Official sponsorship and current cosponsorship for this member in the indexed Congress.':'Find a measure by number or title. Open the full text, follow the roll calls, and read the published law.',
       [nfmt(rows.length)+' bills and resolutions',nfmt(lawEntries.filter(([,v])=>v[3]).length)+' published slip laws',
        index.asOfAction?'Latest indexed action '+niceDate(index.asOfAction):'119th Congress']);
    if(member)sourceButtons(main,[[memberHref(member),'← All records for this member']]);
    const ctl=el('div','record-controls');
    function control(label,control){const wrapper=el('label','',label);wrapper.append(control);ctl.append(wrapper);return control;}
    function select(label,options){
      const input=el('select');
      options.forEach(([value,name])=>{const x=el('option','',name);x.value=value;input.append(x);});
      return control(label,input);
    }
    const input=control('Search by bill, law number, or title',el('input'));
    input.type='search';input.placeholder='H.R. 1, 119-21, or a title';input.value=qs.get('q')||'';
    const view=select('Record type',[['all','Bills & resolutions'],['laws','Public & private laws']]);
    if(requested==='laws')view.value='laws';
    const useFloorFilter=rows.some(x=>Number.isInteger(x[5]));
    const major=select('Legislative progress',[['all','All measures'],
      ['advanced',useFloorFilter?'Passed a chamber or enacted':'Enactment recorded']]);
    if(requested==='major')major.value='advanced';
    const side=select('Chamber',[['all','Both chambers'],['House','House only'],['Senate','Senate only']]);
    const affiliation=member ? select('Member’s role',[['all','Sponsor or cosponsor'],['1','Sponsor only'],['2','Cosponsor only']]) : null;
    main.append(ctl);
    if(requested==='major')main.append(el('p','muted',useFloorFilter?'This view shows measures that passed a chamber or became law; routine simple resolutions stay in the full archive.':'This snapshot can confirm enactments; use All measures for the complete index while the passage ledger is refreshing.'));
    const status=el('p','muted');status.setAttribute('role','status');
    const stack=el('div','record-stack');const nav=el('nav','pager');nav.setAttribute('aria-label','Results pages');
    main.append(status,stack,nav);
    let page=0;
    const limit=28;
    const render=()=>{
      const typed=input.value.trim(),tokens=clean(typed).split(/\s+/).filter(Boolean);let showLaw=view.value==='laws';
      const directLaw=typed.match(/^(?:(?:p\.?l\.?|public law)\s*)?(119)\s*[-–]\s*([1-9]\d*)$/i);
      if(view.value==='all' && (directLaw || /^(?:public|private) law\s+/i.test(typed)))showLaw=true;
      const which=showLaw ? lawEntries.map(([id,[measure,title,date,pkg,category]])=>({id,measure,title,date,pkg,category})) : rows.map(([id,title,date,enactment,_sponsors,advanced])=>({id,title,date,enactment,advanced:advanced===1,measure:id}));
      const found=which.filter(x=>{
        if(!showLaw && major.value==='advanced' && ((!x.advanced && !x.enactment) || /-(?:hres|sres)-/.test(x.id))) return false;
        if(side.value!=='all' && (!x.measure||chamber(x.measure)!==side.value))return false;
        if(affiliation && affiliation.value!=='all' && String(memberRows[x.measure])!==affiliation.value)return false;
        const tag=showLaw?lawCaption(x.id):caption(x.id);
        if(showLaw && directLaw)return x.id===directLaw[1]+'-'+directLaw[2];
        if(!typed)return true;
        if (numberKey(tag)===numberKey(typed)||numberKey(x.id)===numberKey(typed))return true;
        const content=clean([tag,x.id,x.title].join(' '));
        return tokens.every(t=>content.includes(t));
      });
      const exact=x=>[x.id,showLaw?lawCaption(x.id):caption(x.id)].some(y=>numberKey(y)===numberKey(typed)) ? 1:0;
      found.sort((a,b)=>exact(b)-exact(a)||b.date.localeCompare(a.date)||b.id.localeCompare(a.id,'en',{numeric:true}));
      const last=Math.max(0,Math.ceil(found.length/limit)-1);page=Math.min(page,last);
      stack.replaceChildren();nav.replaceChildren();
      status.textContent=found.length?'Showing '+nfmt(page*limit+1)+'–'+nfmt(Math.min((page+1)*limit,found.length))+' of '+nfmt(found.length)+(showLaw?' laws.':' bills and resolutions.'):
        'No indexed records match. Check the number, title, or filters.';
      for(const x of found.slice(page*limit,(page+1)*limit)){
        const card=el('article','record-card');const group=el('div');
        const badge=el('div','tags');const tag=showLaw?lawCaption(x.id):caption(x.id);
        badge.append(el('span','tag '+(showLaw?'law':chamber(x.id).toLowerCase()),tag));
        if(x.enactment)badge.append(el('span','tag law','Enactment recorded'));
        else if(x.advanced)badge.append(el('span','tag','Passed a chamber'));
        if(member)badge.append(el('span','tag',memberRows[x.measure]===1?'Sponsor':'Cosponsor'));
        group.append(badge);
        const h=el('h3');h.append(link(showLaw?lawHref(x.id):billHref(x.id),x.title||tag));group.append(h);
        if(x.date)group.append(el('span','doc-meta',(showLaw?'Enacted ':'Latest action ')+niceDate(x.date)));
        card.append(group,link(showLaw?lawHref(x.id):billHref(x.id),showLaw?'Law file':'Bill file','record-button'));
        stack.append(card);
      }
      if(last>0) for(const [label,delta] of [['Previous page',-1],['Next page',1]]){
        const b=el('button','',label);b.type='button';b.disabled=(delta<0&&page===0)||(delta>0&&page===last);
        b.addEventListener('click',()=>{page+=delta;render();status.scrollIntoView({block:'start'});(nav.querySelector('button:not([disabled])')||input).focus({preventScroll:true});});nav.append(b);
      }
    };
    const refresh=()=>{page=0;render();};
    input.addEventListener('input',refresh);[view,side,affiliation,major].filter(Boolean).forEach(node=>node.addEventListener('change',refresh));
    render();
  }
  (async()=>{
    try{
      const key=qs.get('bill')||'';
      if(validBill(key)&&!key.startsWith('119-')){main.replaceChildren();officialExternalBill(key);return;}
      const index=await get('index');
      if(index.schema!==1)throw Error('Record index format failed verification');
      main.replaceChildren();
      if(qs.has('bill'))await billFile(qs.get('bill'),index);
      else if(qs.has('law'))await lawFile(qs.get('law'),index);
      else await directory(index);
      if(['#source-library','#official-summary','#texts','#actions'].includes(location.hash))document.getElementById(location.hash.slice(1))?.scrollIntoView({block:'start'});
    }catch(e){
      main.replaceChildren();
      add('Congressional records','This record couldn’t be loaded','Check the record number or open the official sources below.');
      const box=section('official-sources','Official documents');
      const key=qs.get('bill')||'';
      sourceButtons(box,[[ 'politics-legislation.html','← Bills & Laws'],
        [validBill(key)?externalBill(key):GPO+'/bulkdata/BILLSTATUS/119','Official bill record'],
        ['https://www.archives.gov/federal-register/laws/current.html','Official public laws register']]);
    }finally{main.setAttribute('aria-busy','false');}
  })();
})();
