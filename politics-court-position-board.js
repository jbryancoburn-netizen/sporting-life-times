(function () {
  'use strict';
  const order = ['roberts','thomas','alito','sotomayor','kagan','gorsuch','kavanaugh','barrett','jackson'];
  const surnames = {roberts:'Roberts',thomas:'Thomas',alito:'Alito',sotomayor:'Sotomayor',kagan:'Kagan',
    gorsuch:'Gorsuch',kavanaugh:'Kavanaugh',barrett:'Barrett',jackson:'Jackson'};
  const categories = {all:'All records',merits:'Merits opinions','emergency-order':'Emergency orders',
    'certiorari-order':'Review orders'};
  const actions = {
    'would-grant-review':'Would grant review','would-deny-stay':'Would deny the stay',
    'would-grant-stay':'Would grant the stay','would-grant-in-part':'Would grant relief in part',
    'did-not-participate':'Did not participate','recused':'Did not participate'
  };
  const writings = {
    'court-opinion':['court','Wrote the Court’s opinion','Joined the Court’s opinion'],
    concurrence:['concur','Wrote a concurrence','Joined a concurrence'],
    'concurrence-in-judgment':['concur','Concurred in the judgment','Joined a concurrence in the judgment'],
    dissent:['dissent','Wrote a dissent','Joined a dissent'],
    'concurrence-in-part-and-dissent-in-part':['dissent','Wrote a partial concurrence and dissent','Joined a partial concurrence and dissent'],
    statement:['statement','Wrote a statement','Joined a statement']
  };
  const docketId=/^(\d{2}-\d{1,6}|\d{2}A\d{1,6})$/;
  function officialUrl(raw) {
    try {
      const u=new URL(raw);
      return u.protocol==='https:' && ['www.supremecourt.gov','supremecourt.gov'].includes(u.hostname)
        && !u.username && !u.password ? u.href : '';
    } catch (_) { return ''; }
  }
  function rows(record) {
    const byName=new Map(order.map(id=>[id,[]]));
    for (const opinion of record.opinions || []) {
      const labels=writings[opinion.role];
      if(!labels) continue;
      const [tone,author,joined]=labels;
      if(byName.has(opinion.author)) byName.get(opinion.author).push({tone,text:author});
      for(const id of opinion.joined || []) if(byName.has(id)) byName.get(id).push({tone,text:joined});
    }
    for(const pos of record.positions || []) {
      if(!actions[pos.position] || !byName.has(pos.justice)) continue;
      byName.get(pos.justice).push({tone:'position',text:actions[pos.position]+(pos.scope?' · '+pos.scope:'')});
    }
    return order.map(id=>({id,name:surnames[id],tags:byName.get(id)}));
  }
  function assemble(term,evidence,cases) {
    const known = new Map(cases.filter(x=>docketId.test(x.id)).map(c=>[c.id,c]));
    const records=[...(term?.cases||[]),...(evidence?.supplementalOrders||[])];
    const used = new Set();
    return records.filter(row=>{
      if(!known.has(row.docketId)||used.has(row.docketId)||!officialUrl(row.opinionUrl)||!(row.classification in categories))return false;
      const kind=known.get(row.docketId).kind;
      if((row.classification==='merits'&&kind!=='merits')||(row.classification==='certiorari-order'&&kind!=='certiorari')
        ||(row.classification==='emergency-order'&&kind!=='emergency')) return false;
      used.add(row.docketId);return true;
    }).sort((a,b)=>String(b.date).localeCompare(String(a.date)) || a.title.localeCompare(b.title));
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={rows,assemble,officialUrl};return;}
  const el=(tag,value,cls)=>{const node=document.createElement(tag);if(value)node.textContent=value;if(cls)node.className=cls;return node;};
  const link=(url,label,cls)=>{const a=el('a',label,cls);a.href=url;return a;};
  const date=(iso)=>/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(iso||'') ? new Intl.DateTimeFormat('en-US',
    {month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(iso+'T12:00:00Z')):'';
  const toCase=id=>'politics-supreme-court.html?case='+encodeURIComponent(id)+'#case-justice-positions';
  let sources;
  function getData(){
    return sources ||= Promise.all([
      'data/scotus-justice-current-term-2026.json',
      'data/scotus-position-evidence-2026.json'
    ].map(path=>fetch(path,{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error(path);return r.json();}).catch(()=>null)));
  }
  function excerptBox(excerpts){
    const quotes=el('div','','cpb-quotes');
    for(const q of excerpts||[]) {
      const url=officialUrl(q.url);
      if(!url || (!surnames[q.justice]&&!q.name) || !q.text || q.text.split(/\s+/).length>25)continue;
      const item=el('figure','','cpb-quote');
      const caption=el('figcaption');
      caption.append(el('strong',q.name || 'Justice '+surnames[q.justice]),el('span',q.role));
      const quote=el('blockquote');quote.append(el('q',q.text));
      item.append(caption,quote,link(url,q.pin+' ↗'));quotes.append(item);
    }
    return quotes.childElementCount?quotes:null;
  }
  function appendForecast(panel,forecast) {
    if(!forecast||!officialUrl(forecast.questionsUrl))return;
    const box=el('section','','cpb-forecast');box.id='case-forecast';
    box.append(el('p','Forecast · '+date(forecast.asOf),'kicker'),el('h3',forecast.lean),
      el('p',forecast.question,'cpb-forecast-question'),el('p',forecast.confidence,'cpb-forecast-confidence'),
      el('p','Editorial projection from published records, not a Court vote or a statistical probability. It is about the ruling’s scope, not whether every removal is lawful.','cpb-caption'));
    const grid=el('div','','cpb-scenarios');
    for(const [label,lean,description] of forecast.scenarios||[]){
      const item=el('div','','cpb-scenario');
      item.append(el('p',label,'kicker'),el('strong',lean),el('p',description));grid.append(item);
    }
    box.append(grid);
    const evidence=el('details','','cpb-forecast-evidence');
    evidence.append(el('summary','See the evidence by justice'));
    for(const item of forecast.justiceSignals||[]){
      const url=officialUrl(item.url);if(!url)continue;
      const row=el('div','','cpb-forecast-signal');
      row.append(el('strong',item.label),el('p',item.lean,'cpb-forecast-question'),
        el('p',item.evidence),link(url,'Read the published opinion or order ↗'));evidence.append(row);
    }
    box.append(evidence);
    const bar=el('div','','cpb-links');
    bar.append(link(forecast.questionsUrl,'Questions the Court agreed to hear ↗'));
    const stay=officialUrl(forecast.currentStayUrl);if(stay)bar.append(link(stay,'September stay, not a merits ruling ↗'));
    box.append(bar);panel.append(box);
  }
  function recordCard(record, evidence, inline) {
    const card=el('div','','cpb-record');
    card.dataset.positionDocket=record.docketId;
    const recordType = {merits:'Merits decision','emergency-order':'Emergency order','certiorari-order':'Order on whether to hear a case'}[record.classification];
    card.append(el('p',recordType+' · No. '+record.docketId+' · '+date(record.date),'kicker'),
      el('h3',record.title),el('p',record.outcome,'cpb-outcome'));
    const cells = rows(record);
    const unknown = cells.filter(r=>!r.tags.length).length;
    const hasCompleteMerits = record.classification==='merits' && !unknown
      && cells.every(r=>r.tags.some(t=>t.tone==='court'||t.tone==='dissent'));
    card.append(el('p',hasCompleteMerits
      ? cells.filter(r=>r.tags.some(t=>t.tone==='court')).length+' of 9 joined or wrote the opinion of the Court. Separate writings can coexist with joining it.'
      : unknown+' of 9 justices have no individually disclosed position or writing in this record. A separate statement does not necessarily disclose a vote.','cpb-caption'));
    const grid=el('ul','','cpb-grid');grid.setAttribute('aria-label','Published positions and writing roles in seniority order');
    for(const row of cells){
      const cell=el('li','','cpb-justice');cell.dataset.justice=row.id;
      cell.dataset.tone=row.tags[0]?.tone||'unknown';
      cell.append(el('strong',row.name));
      if(!row.tags.length)cell.append(el('span','Not disclosed','cpb-role'));
      else for(const tag of row.tags){
        const pdf=officialUrl(record.opinionUrl);
        const jackson=record.docketId==='26A512' && row.id==='jackson' && tag.tone==='dissent';
        const badge=el('span',tag.text,'cpb-role');
        badge.dataset.tone=tag.tone;
        cell.append(badge);
        if(jackson || (tag.tone!=='position' && /\.pdf(?:[?#]|$)/i.test(pdf))){
          const url=jackson ? 'https://www.supremecourt.gov/opinions/26pdf/26a512_new_daeh.pdf#page=2' : pdf;
          const read=link(url,jackson?'Read dissent ↗':'Full PDF ↗','cpb-role');
          read.setAttribute('aria-label',jackson?'Read Justice Jackson’s dissent (PDF, page 2)':row.name+' — '+tag.text+' (full PDF)');
          read.style.textDecoration='underline';
          cell.append(read);
        }
      }
      grid.append(cell);
    }
    card.append(grid);
    if(record.recordNote)card.append(el('p',record.recordNote,'cpb-caption'));
    const bar=el('div','','cpb-links');
    bar.append(link(officialUrl(record.opinionUrl),'Full official '+(record.opinionUrl.includes('/docket/')?'docket entry':'opinion or order')+' ↗'));
    if(!inline) bar.append(link(toCase(record.docketId),'Open casefile →'));
    card.append(bar);
    const quote=excerptBox(evidence?.excerpts?.[record.docketId]);if(quote)card.append(quote);
    return card;
  }
  async function mount(target,{cases,term,casefile}){
    if(!target)return false;
    try{
      const [termData,evidence]=await getData();
      const records=assemble(termData,evidence,cases);
      if(casefile){
        const record=records.find(row=>row.docketId===casefile.id);
        const pending=casefile.kind==='merits'&&!casefile.opinion_date&&!casefile.links?.opinion&&!/decided|dismissed/i.test(casefile.status||'');
        if(!record&&!pending)return false;
        target.append(el('p','The bench · Original public records','kicker'),el('h2','What the justices said and decided'));
        if(record)target.append(recordCard(record,evidence,true));
        else {
          target.append(el('p','No merits decision is indexed. Questions at argument and earlier stays are not votes on the merits.','cpb-caption'));
          const quote=excerptBox(evidence?.excerpts?.[casefile.id]);if(quote)target.append(quote);
          const history=evidence?.historicalComparison?.[casefile.id];
          if(history?.href==='politics-justices.html?issue=immigration')target.append(link(history.href,history.label+' →'));
          appendForecast(target,evidence?.forecasts?.[casefile.id]);
        }
      } else {
        if(!records.length)return false;
        const header=el('div','','cpb-heading');
        header.append(el('p','The bench · October Term '+term,'kicker'),el('h2','Read the Court’s published positions'),
          el('p','Choose a decision or order to see named positions and writings, then open the source. Emergency orders and denials of review are not merits rulings.','cpb-caption'));
        target.append(header);
        const controls=el('div','','cpb-controls');
        const categoryLabel=el('label','Record type'), category=el('select');
        const specificLabel=el('label','Case or application'), select=el('select');
        for(const [key,name] of Object.entries(categories)){const option=el('option',name);option.value=key;category.append(option);}
        categoryLabel.append(category);specificLabel.append(select);controls.append(categoryLabel,specificLabel);target.append(controls);
        const panel=el('div','','cpb-selected');
        target.append(panel);
        const note=el('p',records.length+' indexed opinions or orders with structured published roles. This is a selected set, not a count of all orders, dissents or votes this term.','cpb-caption');
        note.setAttribute('aria-live','polite');target.append(note);
        function draw(){
          const current=records.find(r=>r.docketId===select.value);
          if(current)panel.replaceChildren(recordCard(current,evidence,false));
          else panel.replaceChildren(el('p','No records indexed for this category.','cpb-caption'));
        }
        function choose(){
          const visible=records.filter(r=>category.value==='all'||r.classification===category.value);
          select.replaceChildren();
          for(const record of visible){const option=el('option',record.title+' · '+record.docketId);option.value=record.docketId;select.append(option);}
          select.disabled=!visible.length;draw();
        }
        category.addEventListener('change',choose);select.addEventListener('change',draw);choose();
      }
      target.hidden=false;return true;
    }catch(_){return false;}
  }
  window.SLTCourtPositionBoard={mount};
}());
