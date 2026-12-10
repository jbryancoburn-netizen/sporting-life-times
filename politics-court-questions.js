(function(root){
 'use strict';
 const DOCKET='26-426';
 const COURT='https://www.supremecourt.gov';
 const QUESTIONS=COURT+'/docket/docketfiles/html/qp/26-00426qp.pdf';
 const TRANSCRIPT=COURT+'/oral_arguments/argument_transcripts/2026/26-426_j42k.pdf';
 const BRIEFS={
  government:COURT+'/DocketPDF/26/26-426/430567/20261023180105613_26-426ts_DHS_v_DVD_file.pdf',
  respondents:COURT+'/DocketPDF/26/26-426/432892/20261116164637968_26-426%20Brief.pdf',
  reply:COURT+'/DocketPDF/26/26-426/434181/20261201132208479_26-426rb_DHS_v_DVD_reply_final.pdf'
 };
 // All displayed brief pages are the page numbers printed on the briefs.
 // The separately checked PDF page positions are used for the deep links.
 const LANES=[
  {id:'jurisdiction',name:'Jurisdiction',topic:'Could the district court hear the challenge?',
   briefs:[['government',15,25],['respondents',20,38],['reply',3,9]],
   argument:[[5,'14–16','Thomas · Judicial review'],[7,'3–10','Sotomayor · Earlier judicial review case'],[38,'13–18','Sotomayor · Which claims arise from removal?']]},
  {id:'relief',name:'Classwide relief',topic:'Could it issue classwide declarations and set aside the guidance under the APA?',
   briefs:[['government',25,35],['respondents',47,65],['reply',10,16]],
   argument:[[35,'11–18','Alito · Scope of relief'],[80,'5–21','Gorsuch · Remedy and jurisdiction']]},
  {id:'policy',name:'Removal guidance',topic:'Does the guidance violate immigration law, due process, or protections against torture?',
   briefs:[['government',30,40],['respondents',30,48],['reply',12,18]],
   argument:[[76,'7–19','Alito and Adams · Authority to select a third country'],[21,'18–25','Sotomayor · Notice and review'],[40,'13–18','Sotomayor · Diplomatic assurances']],
   subtopics:[
    ['8 U.S.C. §1231(b)',[['government',31,41],['respondents',30,48],['reply',13,19]]],
    ['Convention Against Torture / FARRA',[['government',35,45],['respondents',37,55],['reply',17,23]]],
    ['Due process',[['government',38,48],['respondents',40,58],['reply',20,26]]]
   ]}
 ];
 const briefNames={government:'Government brief',respondents:'Respondents’ brief',reply:'Government reply'};
 const stages=['Question','Briefs','Argument','Ruling'];
 function elem(type,cls,copy){
  const n=document.createElement(type);if(cls)n.className=cls;if(copy)n.textContent=copy;return n;
 }
 function official(value){
  try{
   const u=new URL(typeof value==='object'&&value?value.url:value);
   return u.protocol==='https:'&&!u.username&&!u.password&&['www.supremecourt.gov','supremecourt.gov'].includes(u.hostname)?u.href:null;
  }catch(_){return null}
 }
 function pin(url,pdfPage){return url+'#page='+pdfPage}
 function link(label,url,extra){
  const a=elem('a','court-qt-link',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';
  if(extra)a.append(elem('span','court-qt-link-detail',extra));
  return a;
 }
 function brief([side,printPage,pdfPage]){
  return link(briefNames[side],pin(BRIEFS[side],pdfPage),'p. '+printPage);
 }
 function stage(n,content,variant){
  const cell=elem('li','court-qt-stop');
  cell.dataset.stage=stages[n].toLowerCase();
  if(variant)cell.dataset.state=variant;
  const marker=elem('span','court-qt-marker',String(n+1));marker.setAttribute('aria-hidden','true');
  const wrap=elem('div','court-qt-stop-inner');
  wrap.append(elem('h4','court-qt-stop-label',stages[n]),...content);
  cell.append(marker,wrap);return cell;
 }
 function lane(row,i,opinion){
  const n=elem('article','court-qt-lane');n.dataset.question=row.id;
  const heading=elem('header','court-qt-lane-head');
  const number=elem('span','court-qt-number','Q'+(i+1));
  const copy=elem('div','court-qt-lane-title');copy.append(elem('h3','',row.name),elem('p','',row.topic));
  heading.append(number,copy);
  const list=elem('ol','court-qt-stops');
  list.setAttribute('aria-label',row.name+' from review to ruling');
  const arg=row.argument.map(([p,lines,title])=>link(title,pin(TRANSCRIPT,p+1),'Tr. '+(lines.includes(':')?lines:p+':'+lines)));
  list.append(stage(0,[link('Court’s questions presented',QUESTIONS,'Question '+(i+1))]),
      stage(1,row.briefs.map(brief)),stage(2,arg),
      stage(3,opinion?[link('Official opinion',opinion),elem('p','court-qt-wait','Question-level disposition not yet verified.')]:
       [elem('span','court-qt-pending','Open'),elem('p','court-qt-wait','No merits decision indexed for this question. The stay orders are separate.')],
       opinion?'unverified':'pending'));
  n.append(heading,list);
  if(row.subtopics){
   const details=elem('details','court-qt-subtopics');
   details.append(elem('summary','','See the three grounds in the briefs'));
   const content=elem('div','court-qt-subgrid');
   for(const [name,sources] of row.subtopics){
    const group=elem('section','court-qt-subtopic');
    group.append(elem('h4','',name),...sources.map(brief));content.append(group);
   }
   details.append(content);n.append(details);
  }
  return n;
 }
 function mount(container,caseRecord){
  if(!container||caseRecord?.id!==DOCKET)return false;
  const opinions=caseRecord.links?.opinion;
  const opinion=(Array.isArray(opinions)?opinions:[opinions]).map(official).find(Boolean);
  const heading=elem('header','court-qt-head');
  heading.append(elem('p','court-qt-kicker','Merits docket · No. '+DOCKET),
   elem('h2','court-qt-title','Question tracker'),
   elem('p','court-qt-intro','Pick a legal question and follow it through the parties’ briefs, the argument, and the Court’s eventual ruling.'));
  const controls=elem('div','court-qt-controls');
  controls.setAttribute('role','group');controls.setAttribute('aria-label','Filter by question');
  const rows=LANES.map((q,i)=>lane(q,i,opinion));
  const layout=elem('div','court-qt-lanes');layout.append(...rows);
  const options=[['all','All questions'],...LANES.map(q=>[q.id,q.name])];
  const buttons=options.map(([id,label])=>{
   const b=elem('button','court-qt-filter',label);b.type='button';b.dataset.questionFilter=id;
   b.setAttribute('aria-pressed',String(id==='all'));
   b.addEventListener('click',()=>{
    buttons.forEach(btn=>btn.setAttribute('aria-pressed',String(btn===b)));
    rows.forEach(row=>{row.hidden=id!=='all'&&row.dataset.question!==id});
   });
   return b;
  });
  controls.append(...buttons);
  const note=elem('p','court-qt-note','The Court also invited additional questions. The government identified none in its opening brief. ');
  note.append(link('See the opening brief, p. I',pin(BRIEFS.government,2)));
  container.classList.add('court-qt');
  container.replaceChildren(heading,controls,layout,note);
  return true;
 }
 root.SLTCourtQuestionTracker={mount};
})(window);
