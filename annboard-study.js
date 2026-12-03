'use strict';
(() => {
  const el=id=>document.getElementById(id);
  const visible=()=>!el('annboardView').hidden && !el('indexStrategy').hidden;
  const dayString=value=>typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const num=(v,places=0)=>Number.isFinite(v)?v.toLocaleString('zh-CN',{minimumFractionDigits:places,maximumFractionDigits:places}):'—';
  const pct=(v,signed=false)=>Number.isFinite(v)?(signed && v>0?'+':'')+num(v,2)+'%':'—';
  const ratio=v=>Number.isFinite(v)?num(v,2)+' 倍':'—';
  const labels={holdout:'全主板连续留出',securityHoldout:'时间与股票双隔离',holdout2024H2:'2024 年下半年',holdout2025:'2025 年',holdout2026:'2026 年截至研究日',validation:'验证预选段',research:'开发段',forward:'冻结后前向记录',forwardSecurity:'隔离股票前向记录'};
  const label=p=>labels[p.id]||p.label||p.id;
  const fmtScope=p=>p.start+' 至 '+p.end+' · '+num(p.sessions??p.days)+' 个交易日';
  const hasFour=h=>h?.closed>=30 && h.winRate>60 && h.payoff>=1.5 && h.netReturn>0;
  let report,request,periods,rules,selected,day,chosenDate,sequence=0;
  function node(tag,text,cls) {
    const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;
  }
  function options(id,pairs){el(id).replaceChildren(...pairs.map(([value,text])=>new Option(text,value)));}
  function preferred(id,value){if([...el(id).options].some(o=>o.value===value))el(id).value=value;}
  function putQuery(changes){
    const u=new URL(location.href);u.searchParams.set('researchTab','annboard');
    for(const [k,v] of Object.entries(changes)){if(v)u.searchParams.set(k,v);else u.searchParams.delete(k);}
    history.replaceState(history.state,'',u);
  }
  async function read(path){
    const r=await pagesFetch('/api/index-strategy/'+path,{cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status);return r.json();
  }
  function link(url,text){
    if(typeof url!=='string')return null;
    try{
      const u=new URL(url);
      if(u.protocol!=='https:' || u.username || u.password)return null;
      const a=node('a',text);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return a;
    }catch{return null;}
  }
  function confirmed(p,sid,h){
    if(!hasFour(h)||!selected.has(sid)||h.completeCoverage!==true||h.unverified>0)return false;
    return p.id==='holdout'?h.confirmatoryPass===true:p.id==='securityHoldout' && h.pass===true;
  }
  function status(p,s,h){
    if(!Number.isFinite(h.closed)||!Number.isFinite(h.netReturn))return '资料待核';
    if(!h.closed)return '零笔平仓';
    if(h.closed<30)return '平仓样本不足';
    if(confirmed(p,s.id,h))return '预选留出达标';
    if(hasFour(h) && (h.completeCoverage!==true||h.unverified>0))return '四项数值达标，覆盖待核';
    if(hasFour(h))return selected.has(s.id)?'四项数值达标':'对照四项数值达标';
    return '本段未达四项';
  }
  function showResults(){
    const pid=el('abPeriod').value,sid=el('abRule').value,mode=el('abFilter').value;
    const outlet=el('abResults');outlet.replaceChildren();
    const verified=el('abEvidence').value==='verified';
    const evaluated=verified?(report.verifiedOnly?.periods||[]):periods;
    const help=el('abEvidenceNote');help.hidden=!verified;
    help.textContent=verified?(report.verifiedOnly?.method||'独立重算账户，只允许公告目录完整的确认窗口入选。整个区间照常逐日估值，该项用于核对覆盖差异。'):'';
    const headings=['策略','平仓笔数','出手胜率','盈亏比','扣费组合收益','日期命中率','命中日 / 已结日','最大回撤','判定'];
    for(const p of evaluated.filter(v=>!pid||v.id===pid)){
      const figure=node('figure'),title=node('figcaption',label(p)+' · '+fmtScope(p));figure.append(title);
      if(p.scope)figure.append(node('p',p.scope,'ix-note'));
      const wrap=node('div',null,'table-wrap'),t=node('table');t.setAttribute('aria-label',label(p));
      const hrow=t.createTHead().insertRow();
      for(const v of headings){const h=node('th',v);h.scope='col';hrow.append(h);}
      const body=t.createTBody();
      for(const s of report.strategies){
        const h=p.stats?.[s.id];
        if(!h || (sid && sid!==s.id) || (mode==='selected'&&!selected.has(s.id)) || (mode==='numeric'&&!hasFour(h))||(mode==='pass'&&(verified||!confirmed(p,s.id,h))))continue;
        const row=body.insertRow(),th=node('th',s.name);th.scope='row';
        th.append(node('small',selected.has(s.id)?'验证段预选':s.kind==='baseline'?'补档基线':'研究规则'));row.append(th);
        const fields=[num(h.closed),pct(h.winRate),ratio(h.payoff),pct(h.netReturn,true),pct(h.dateHitRate),
          num(h.hitDays)+' / '+num(h.settledDays),pct(h.maxDrawdown),verified?(h.closed<30?'完整窗口样本不足':hasFour(h)?'完整窗口数值达标':'完整窗口未达四项'):status(p,s,h)];
        for(let i=0;i<fields.length;i++){
          const td=row.insertCell();td.dataset.label=headings[i+1];td.textContent=fields[i];
          if(i===0)td.append(node('small','盈利 '+num(h.wins)+' 笔'));
          if(i===fields.length-1){
            td.className=!verified&&confirmed(p,s.id,h)?'ab-result ab-confirmed':'ab-result';
            const misses=Array.isArray(h.missingDays)?h.missingDays.length:h.missingDays;
            if(verified&&Number.isFinite(h.admittedSessions))td.append(node('small','允许入选 '+num(h.admittedSessions)+' 日'));
            if(misses>0&&!verified)td.append(node('small',num(misses)+' 日输入覆盖待核'));
            if(h.unverified>0)td.append(node('small',num(h.unverified)+' 笔成交待核'));
          }
        }
      }
      if(body.rows.length){wrap.append(t);figure.append(wrap);}
      else figure.append(node('p','当前区间没有符合筛选条件的策略。','iex-empty'));
      outlet.append(figure);
    }
    if(!outlet.childNodes.length)outlet.append(node('p','该账户暂无此口径的已归档回测。','iex-empty'));
  }
  function addRules(){
    const area=el('abRules');area.replaceChildren();const list=node('ul',null,'ab-list');
    for(const s of report.strategies){
      const li=node('li');li.append(node('b',s.name+'　'),document.createTextNode(s.rule||s.description||''));
      const details=[];
      if(Number.isFinite(s.take))details.push('止盈 '+pct(100*s.take));
      if(Number.isFinite(s.stop))details.push('止损 '+pct(100*s.stop));
      if(Number.isFinite(s.hold))details.push('持有上限 '+num(s.hold)+' 日');
      if(details.length)li.append(node('small','　'+details.join('，'),'ab-muted'));list.append(li);
    }
    area.append(list);if(report.selection?.criteria)area.append(node('p',report.selection.criteria));
    for(const m of report.method||[])if(typeof m==='string'&&m!==report.selection?.criteria)area.append(node('p',m));
  }
  function addSources(){
    const out=el('abSources');out.replaceChildren();
    if(report.sourceNote)out.append(node('p',report.sourceNote));
    const cov=report.catalogEvidence||{},kinds=cov.byFamily||cov.strategyCoverage||{},totals=[];
    for(const [kind,counts] of Object.entries(kinds)){
      const n={buyback:'回购',earnings:'业绩预增'}[kind]||kind;
      const facts=[n];
      if(Number.isFinite(counts.knownEvents))facts.push('已核实 '+num(counts.knownEvents)+' 份');
      const total=counts.totalSessions??counts.confirmationDates,complete=counts.completeSessions??counts.completeSignalDates;
      if(Number.isFinite(total)&&Number.isFinite(complete))facts.push('目录覆盖完整 '+num(complete)+' / '+num(total)+' 个交易日');
      if(facts.length>1){const summary=facts.join(' · ');totals.push(summary);out.append(node('p',summary));}
    }
    el('abCoverageTotals').textContent=totals.join('。')+(totals.length?'。':'');
    if(cov.sourceWindowStart&&cov.sourceWindowEnd)out.append(node('p','目录核对日期 '+cov.sourceWindowStart+' 至 '+cov.sourceWindowEnd+
      (Number.isFinite(cov.batches)?'，共 '+num(cov.batches)+' 批公告检索。':'。')));
    for(const [family,facts] of Object.entries(kinds)){
      const n={buyback:'回购',earnings:'业绩预增'}[family]||family,evidence=[];
      if(Number.isFinite(facts.uniqueStocks))evidence.push('涉及 '+num(facts.uniqueStocks)+' 只证券');
      if(Number.isFinite(facts.afterOldSnapshot))evidence.push('旧快照结束后补入 '+num(facts.afterOldSnapshot)+' 个股票披露日');
      if(Number.isFinite(facts.verifiedDisclosureDays)&&Number.isFinite(cov.naturalDays))evidence.push('自然日目录已核实 '+num(facts.verifiedDisclosureDays)+' / '+num(cov.naturalDays)+' 日');
      if(evidence.length)out.append(node('p',n+' · '+evidence.join('，')+'。'));
    }
    const forecast=cov.profitClassification||{};
    if(Number.isFinite(forecast.structuredMainRows)){
      const proof=['核对主板预增记录 '+num(forecast.structuredMainRows)+' 条'];
      if(Number.isFinite(forecast.matched))proof.push('配对到公告原文 '+num(forecast.matched)+' 条');
      if(Number.isFinite(forecast.genericMatched))proof.push('其中 '+num(forecast.genericMatched)+' 条的标题未写“预增”');
      if(Number.isFinite(forecast.unresolved))proof.push('尚待核实 '+num(forecast.unresolved)+' 条');
      const paragraph=node('p',proof.join('，')+'。');const source=link(forecast.source,'查看业绩预告数据源');
      if(source)paragraph.append(' ',source);out.append(paragraph);
    }
    if(cov.sourceMethod)out.append(node('p',cov.sourceMethod));
    if(cov.definition)out.append(node('p',cov.definition.replace(/^completeSessions /,'完整确认窗口')));
    if(typeof cov.note==='string')out.append(node('p',cov.note));
    const srcs=(report.sources||[]).map(s=>link(s.url,s.name||'查看数据来源')).filter(Boolean);
    if(srcs.length){const links=node('p');srcs.forEach((s,i)=>{if(i)links.append(' · ');links.append(s);});out.append(links);}
    if(!out.childElementCount)out.append(node('p','各区间表列出资料缺失日数，当日筛选可核对公告来源。'));
  }
  function describe(){
    const h=periods.find(p=>p.id==='holdout'),mirror=periods.find(p=>p.id==='securityHoldout');
    const passed=p=>report.strategies.filter(s=>confirmed(p,s.id,p.stats[s.id]));
    const raw=p=>report.strategies.filter(s=>hasFour(p?.stats?.[s.id]));
    const printed=h?passed(h):[];
    const numeric=h?raw(h):[];
    el('abDecision').textContent=!h?'当前五年窗口没有可核实的连续留出账户。':printed.length?'连续留出核验达标 '+printed.map(s=>s.name).join('、')+'。':
      numeric.length?'连续留出 '+num(report.strategies.length)+' 套中，'+numeric.map(s=>'“'+s.name+'”').join('、')+' 满足四项数值。验证段预选后确认达标 0 套。':'连续留出 '+num(report.strategies.length)+' 套策略，四项同时达标 0 套。';
    const box=el('abSummary'),highlights=el('abHighlights');box.replaceChildren();highlights.replaceChildren();
    for(const s of numeric){
      const v=h.stats[s.id],a=node('article',null,'ab-lead');
      a.append(node('h3',s.name+' · '+(selected.has(s.id)?'验证段预选':'留出对照')),
        node('p','平仓 '+num(v.closed)+' 笔，盈利 '+num(v.wins)+' 笔 · 胜率 '+pct(v.winRate)+' · 盈亏比 '+ratio(v.payoff)),
        node('p','扣费组合收益 '+pct(v.netReturn,true)+' · 最大回撤 '+pct(v.maxDrawdown)+' · 日期命中 '+num(v.hitDays)+' / '+num(v.settledDays)+' 日（'+pct(v.dateHitRate)+'）'));
      const buttons=node('div',null,'ab-actions'),segments=node('button','查看各段成绩','method-btn');segments.type='button';
      segments.onclick=()=>{el('abEvidence').value='all';el('abPeriod').value='';el('abRule').value=s.id;el('abFilter').value='all';putQuery({annPeriod:'all',annRule:s.id});showResults();el('abMetricsTitle').scrollIntoView({block:'start'});};
      buttons.append(segments);
      const last=(report.signalDates?.[s.id]||[]).filter(d=>h.start<=d&&d<=h.end).at(-1);
      if(last){
        const recent=node('button','最近入选 K 线','method-btn');recent.type='button';
        recent.onclick=async()=>{el('abPool').value='main';el('abPickRule').value=s.id;putQuery({annPool:'main',annPick:s.id});await loadDay(last,true);el('abDaily').scrollIntoView({block:'start'});
          const c=day?.date===last&&day.candidates.find(v=>v.strategy===s.id);if(c)window.researchCandles.openCandidate(last,c,s.name);};
        buttons.append(recent);
      }
      a.append(buttons);highlights.append(a);
    }
    for(const p of [h,mirror].filter(Boolean)){
      const a=node('article');a.append(node('h3',label(p)),node('p',fmtScope(p),'ix-note'),node('p','四项数值达标 '+num(raw(p).length)+' 套 · 预选核验达标 '+num(passed(p).length)+' 套'));
      const names=raw(p).map(s=>s.name);if(names.length)a.append(node('p',names.join('、'),'ab-muted'));box.append(a);
    }
    const names=[...selected].map(id=>rules.get(id)?.name||id);
    el('abIsolation').textContent=(names.length?'预选策略为 '+names.join('、')+'。':'验证段没有策略通过预选。')+(report.validationNote||'');
    el('abRange').textContent=report.dates[0]+' 至 '+report.asOf+' · '+num(report.dates.length)+' 个交易日 · '+num(report.strategies.length)+' 套规则';
  }
  function setup(){
    selected=new Set(report.selection?.selected||[]);rules=new Map(report.strategies.map(s=>[s.id,s]));
    periods=[...report.periods];
    for(const [id,key] of [['forward','stats'],['forwardSecurity','securityStats']]){
      const f=report.forward;
      if(f?.days>0&&f[key]&&Object.keys(f[key]).length)periods.push({...f,id,stats:f[key]});
    }
    const order=Object.keys(labels);
    periods.sort((a,b)=>(order.includes(a.id)?order.indexOf(a.id):100)-(order.includes(b.id)?order.indexOf(b.id):100));
    const ruleOpts=[['','全部策略'],...report.strategies.map(s=>[s.id,s.name])];options('abRule',ruleOpts);options('abPickRule',ruleOpts);
    el('abEvidence').options[1].disabled=!report.verifiedOnly?.periods?.length;
    options('abPeriod',[...periods.map(p=>[p.id,label(p)]),['','全部区间']]);
    const q=new URL(location.href).searchParams;preferred('abPeriod',q.get('annPeriod')==='all'?'':q.get('annPeriod')||'holdout');preferred('abRule',q.get('annRule'));preferred('abPickRule',q.get('annPick'));preferred('abPool',q.get('annPool'));
    el('abDate').min=report.dates[0];el('abDate').max=report.asOf;
    addRules();addSources();describe();showResults();
    el('abReport').hidden=false;el('abLoad').hidden=true;el('abRetry').hidden=true;
  }
  function makePick(c,security){
    const card=node('article'),h=node('h3'),name=c.name||c.code,rule=rules.get(c.strategy)?.name||c.strategy;
    const title=node('button',name+' '+c.code,'ab-stock');title.type='button';title.setAttribute('aria-label','查看'+name+' '+c.code+'信号日 K 线');
    title.onclick=()=>window.researchCandles.openCandidate(day.date,c,rule);
    h.append(title);card.append(h,node('p',rule+' · 第 '+num(c.rank)+' 名','ab-muted'),node('p','收盘 '+num(c.close,2)+' 元 · 涨跌 '+pct(c.change,true)));
    if(c.reason)card.append(node('p',c.reason));
    if(c.announcementTitle&&!String(c.reason||'').includes(c.announcementTitle))card.append(node('p',c.announcementTitle));
    if(c.announcementDate&&!String(c.reason||'').includes(c.announcementDate))card.append(node('p','公告披露日 '+c.announcementDate,'ab-muted'));
    const metrics=c.metrics||{},extra=[['量比','倍'],['20日收益(%)','%'],['3日相对指数(百分点)',' 个百分点'],['收盘位置(%)','%']].filter(([k])=>Number.isFinite(metrics[k]));
    if(extra.length)card.append(node('p',extra.map(([k,u])=>k.split('(')[0]+' '+num(metrics[k],2)+u).join(' · '),'ab-muted'));
    const actions=node('p'),source=link(c.sourceUrl,'查看披露原文');
    if(source)actions.append(source);
    const cmp=node('button','查看该策略成绩','ab-to-result');cmp.type='button';
    cmp.onclick=()=>{const current=periods.find(p=>p.start<=day.date&&day.date<=p.end&&['research','validation'].includes(p.id));
      preferred('abPeriod',current?.id||(security?'securityHoldout':'holdout'));preferred('abRule',c.strategy);el('abFilter').value='all';
      putQuery({annPeriod:el('abPeriod').value,annRule:c.strategy});showResults();el('abMetricsTitle').scrollIntoView({block:'start'});};
    actions.append(cmp);card.append(actions);return card;
  }
  function drawDay(){
    if(!day)return;
    const security=el('abPool').value==='isolated',sid=el('abPickRule').value;
    const market=security?day.securityMarket:day.market;
    const area=el('abTape'),picks=el('abPicks'),diag=el('abDiagnostics');
    area.replaceChildren();picks.replaceChildren();diag.replaceChildren();
    const obs={historical:'历史收盘回放',forward:'按时归档的前向信号',retrospective:'事后补录，未计入前向成绩'};
    el('abDayStatus').textContent=obs[day.observationStatus]||'归档收盘行情';
    const stocks=((security?day.securityCandidates:day.candidates)||[]).filter(c=>!sid||sid===c.strategy);
    const selectedCoverage=(security?day.securityCoverage:day.coverage)||{},details=(security?day.securityDiagnostics:day.diagnostics)||{};
    if(!market && security){el('abCount').textContent='该日没有独立证券隔离账户。';return;}
    const m=market||{},nums=node('dl',null,'cycle-numbers');
    const marks=[['沪深 300 收盘',num(m.close,2)],['指数当日涨跌',pct(m.change,true)],['指数 20 日均线',num(m.ma20,2)],
      ['上涨家数占比',pct(m.breadth)],['前一日上涨占比',pct(m.priorBreadth)],['可筛股票',Number.isFinite(m.eligible)?num(m.eligible)+' 只':'—']];
    for(const [key,val] of marks){const n=node('div');n.append(node('dt',key),node('dd',val));nums.append(n);}area.append(nums);
    const applicable=sid?[sid]:report.strategies.map(s=>s.id),partial=applicable.some(id=>selectedCoverage[id]?.complete!==true);
    el('abCount').textContent=num(stocks.length)+' 笔入选 · '+num(new Set(stocks.map(c=>c.code)).size)+' 只股票。'+(partial?'当日部分公告或筛选输入覆盖待核。':'');
    for(const c of stocks)picks.append(makePick(c,security));
    if(!stocks.length)picks.append(node('p',partial?'当前条件下没有可核实的入选；覆盖仍有缺口。':'这个交易日未触发所选规则。','iex-empty'));
    const list=node('ul',null,'ab-list');
    for(const id of applicable){
      const cv=selectedCoverage[id],notice=typeof details[id]==='string'?details[id]:null;
      const text=notice||cv?.reason;if(!text&&!cv)continue;
      const li=node('li');li.append(node('b',(rules.get(id)?.name||id)+'　'),document.createTextNode(text||''),
        node('small','　'+(cv?.complete===true?'当日输入已核实':'资料覆盖待核'),'ab-muted'));list.append(li);
    }
    if(list.childNodes.length){const box=node('details',null,'ix-stages');box.append(node('summary','当日各策略与公告覆盖'),list);diag.append(box);}
  }
  async function loadDay(value,write=false){
    if(!report||!dayString(value))return;
    const token=++sequence;chosenDate=value;day=null;el('abDate').value=value;el('asof').textContent=value;
    for(const id of ['abTape','abPicks','abDiagnostics','abCount'])el(id).replaceChildren();
    if(write)putQuery({annDate:value});
    el('abPrev').disabled=!report.dates.some(d=>d<value);el('abNext').disabled=!report.dates.some(d=>d>value);
    el('abLast').disabled=value===report.asOf;el('abDayRetry').hidden=true;
    if(!report.dates.includes(value)){el('abDayStatus').textContent='这个日期没有收盘日档。可切换到相邻交易日。';return;}
    el('abDayStatus').textContent='读取当日公告与入选记录…';
    try{
      const record=await read('annboard-days/'+value+'.json');if(token!==sequence||!visible())return;
      if(record.date!==value)throw Error('日档日期不匹配');day=record;drawDay();
    }catch(e){
      if(token!==sequence||!visible())return;el('abDayStatus').textContent='日档读取失败（'+e.message+'）。';el('abDayRetry').hidden=false;
    }
  }
  async function start(){
    if(!visible())return;
    try{
      if(!report){
        if(!request)request=read('annboard.json').finally(()=>{request=null;});
        const r=await request;if(!visible())return;
        if(!Array.isArray(r.strategies)||!r.dates?.length||!Array.isArray(r.periods))throw Error('缺少策略、交易日或分段账本');
        report=r;setup();
      }
      const val=new URL(location.href).searchParams.get('annDate');await loadDay(dayString(val)?val:chosenDate||report.asOf);
    }catch(e){if(visible()){el('abLoad').hidden=false;el('abLoad').textContent='公告研究暂时无法读取（'+e.message+'）。';el('abRetry').hidden=false;}}
  }
  el('abJump').onclick=()=>el('abDaily').scrollIntoView({block:'start'});
  el('abFilter').onchange=showResults;el('abEvidence').onchange=showResults;
  for(const [id,name] of [['abPeriod','annPeriod'],['abRule','annRule']])el(id).onchange=()=>{putQuery({[name]:el(id).value|| (id==='abPeriod'?'all':'')});showResults();};
  for(const [id,name] of [['abPickRule','annPick'],['abPool','annPool']])el(id).onchange=()=>{putQuery({[name]:el(id).value});drawDay();};
  el('abPrev').onclick=()=>report&&loadDay(report.dates.filter(d=>d<chosenDate).at(-1),true);
  el('abNext').onclick=()=>report&&loadDay(report.dates.find(d=>d>chosenDate),true);
  el('abDate').onchange=e=>loadDay(e.target.value,true);el('abLast').onclick=()=>report&&loadDay(report.asOf,true);
  el('abRecent').onclick=()=>{
    if(!report)return;const hist=(el('abPool').value==='isolated'?report.securitySignalDates:report.signalDates)||{},id=el('abPickRule').value;
    const ds=Object.entries(hist).filter(([k])=>!id||k===id).flatMap(([,values])=>values).filter(d=>d<=chosenDate&&d>=report.dates[0]).sort();
    if(ds.length)loadDay(ds.at(-1),true);else el('abDayStatus').textContent='截至所选日期，这个账户及策略没有已归档的入选日。';
  };
  el('abRetry').onclick=start;el('abDayRetry').onclick=()=>loadDay(chosenDate);
  addEventListener('annboard-enter',start);if(visible())start();
})();
