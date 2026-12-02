'use strict';
(() => {
  const el=id=>document.getElementById(id), esc=s=>escapeHtml(String(s??'—'));
  const num=(x,n=0)=>Number.isFinite(x)?x.toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
  const pct=x=>Number.isFinite(x)?num(x,2)+'%':'—';
  const options=(select,pairs)=>select.replaceChildren(...pairs.map(([id,name])=>new Option(name,id)));
  const visible=()=>!el('indexStrategy').hidden&&!el('heatView').hidden;
  const batches={one:{file:'heat-study.json',days:'heat-days',csv:'heat'},two:{file:'heat-round2.json',days:'heat-round2-days',csv:'heat-round2'},three:{file:'heat-round3.json',days:'heat-round3-days',csv:'heat-round3'}};
  let batch=Object.hasOwn(batches,new URL(location.href).searchParams.get('heatBatch'))?new URL(location.href).searchParams.get('heatBatch'):'one',roundToken=0;
  el('heatBatch').value=batch;
  let report,day,seq=0,loading=null,chosen='',names={},trades=null,tradeTask=null,ranking=null;
  async function get(path){const r=await pagesFetch('/api/index-strategy/'+path,{cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status);return r.json();}
  function readTrades(csv){
    const rows=[];let quote=false,value='',row=[];
    for(let i=0;i<csv.length;i++){
      const c=csv[i];
      if(c==='"'){if(quote&&csv[i+1]==='"'){value+='"';i++;}else quote=!quote;}
      else if(c===','&&!quote){row.push(value);value='';}
      else if(c==='\n'&&!quote){row.push(value.replace(/\r$/,''));rows.push(row);row=[];value='';}
      else value+=c;
    }
    if(row.length){row.push(value.replace(/\r$/,''));rows.push(row);}
    const header=rows.shift(),idx=s=>header.indexOf(s),out=new Map();
    for(const r of rows)out.set([r[idx('signalDate')],r[idx('strategy')],r[idx('code')]].join('|'),{
      status:r[idx('status')],entryDate:r[idx('entryDate')],exitDate:r[idx('exitDate')],netPct:r[idx('netPct')],reason:r[idx('reason')],orderDate:r[idx('orderDate')],open:r[idx('entryOpenRaw')],limit:r[idx('entryLimitRaw')],cancelled:r[idx('gapCancelled')]?.toLowerCase()==='true'});
    return out;
  }
  function ledger(){
    const token=roundToken;
    if(!tradeTask)tradeTask=pagesFetch('/api/index-strategy/'+batches[batch].csv+'-trades.csv').then(r=>{if(!r.ok)throw Error();return r.text();}).then(s=>{const t=readTrades(s.replace(/^\uFEFF/,''));if(token===roundToken)trades=t;return t;}).catch(e=>{if(token===roundToken)tradeTask=null;throw e;});
    return tradeTask;
  }
  function preselected(){return report?.selection?.selected||report?.selectedForHoldout||[];}
  function approved(id){
    const h=report.periods.find(p=>p.id==='holdout')?.stats[id];
    return Boolean(h?.pass)&&(batch==='one'||preselected().includes(id));
  }
  function results(){
    const last=report.periods.find(p=>p.id==='holdout');
    const periods=[last,...report.periods.filter(p=>p!==last)].filter(Boolean);
    if(report.forward)periods.push({...report.forward,id:'forward',label:'冻结后逐日观察',sessions:report.forward.days});
    const target=el('heatPeriod').value;
    el('heatTables').innerHTML=periods.filter(p=>!target||target===p.id).map(p=>{
      const heading='<section class="cycle-period '+(p.id==='holdout'?'holdout':'')+'"><h3>'+esc(p.label)+'</h3><small>'+esc(p.start)+' 至 '+esc(p.end)+' · '+num(p.sessions)+' 个交易日</small>';
      if(!p.sessions)return heading+'<p class="iex-empty">尚无按时归档的收盘记录。</p></section>';
      const headers=['策略','平仓 / 已发信号','出手胜率','盈亏比','扣费组合收益','最大回撤','日期命中率','可核验日'];
      const rows=report.strategies.map(s=>{
        const h=p.stats[s.id],status=h.available===false?'模型训练期':batch!=='one'&&p.id==='holdout'&&!preselected().includes(s.id)?'未入围 · 对照':h.pass?'全部达标':[!h.eligibleSample?'样本不足':'',!h.completeCoverage?'覆盖有缺口':'',!h.metricsPass&&h.eligibleSample?'指标未达标':''].filter(Boolean).join(' · ')||'观察中';
        const cells=[num(h.closed)+' / '+num(h.signals),pct(h.winRate)+'<small>'+num(h.wins)+' 笔盈利</small>',Number.isFinite(h.payoff)?num(h.payoff,2)+' 倍':'—',pct(h.netReturn),pct(h.maxDrawdown),pct(h.dateHitRate)+'<small>'+num(h.hitDays)+' 命中 / '+num(h.settledDays)+' 已结日</small>',num(h.coverageDays)+' / '+num(p.sessions)];
        return '<tr><th scope="row">'+esc(s.name)+(batch!=='one'&&preselected().includes(s.id)?' · 入围':'')+'<small>'+status+'</small></th>'+cells.map((v,i)=>'<td data-col="'+headers[i+1]+'">'+v+'</td>').join('')+'</tr>';
      }).join('');
      return heading+'<div class="table-wrap"><table><thead><tr>'+headers.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div></section>';
    }).join('');
  }
  function setup(){
    names=Object.fromEntries(report.strategies.map(s=>[s.id,s.name]));
    const links=el('heatResults').querySelectorAll('.iex-downloads a');
    links[0].href='api/index-strategy/'+batches[batch].csv+'-trades.csv';
    links[1].href='api/index-strategy/'+batches[batch].csv+'-equity.csv';
    el('heatSelection').textContent=batch!=='one'?'验证段预选：'+(preselected().map(id=>names[id]).join('、')||'无策略入围，精选账户保持现金')+'。其余策略保留作对照。':'';
    const hold=report.periods.find(p=>p.id==='holdout'),passed=report.strategies.filter(s=>approved(s.id)),sample=report.strategies.filter(s=>hold?.stats[s.id]?.eligibleSample);
    el('heatFinding').textContent=!hold?'完整留出段已超出当前滚动五年，暂无窗内达标记录。':hold.sessions+' 日最终留出：'+(passed.length?'达标 '+passed.map(s=>s.name).join('、'):'没有策略同时通过全部门槛')+'。'+sample.length+' / '+report.strategies.length+' 套有至少 30 笔平仓和 10 个已结信号日。';
    el('heatMethod').textContent=report.validationNote+' 每段独立起算。胜率按扣费后盈利平仓笔数计；日期命中按同一信号日已成交股票全部结清后的等权净收益为正计。';
    options(el('heatPeriod'),[['','全部区间'],...report.periods.slice().reverse().map(p=>[p.id,p.label]),...(report.forward?[['forward','冻结后逐日观察']]:[])]);
    options(el('heatFilter'),[['','全部策略'],...report.strategies.map(s=>[s.id,s.name])]);
    const sources=(Array.isArray(report.sources)?report.sources:[]).filter(s=>/^https?:\/\//.test(s.url||'')).map(s=>'<a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.name)+'</a>');
    el('heatRules').innerHTML='<ul>'+report.strategies.map(s=>'<li><b>'+esc(s.name)+'</b>　'+esc(s.rule)+'</li>').join('')+'</ul>'+
      (report.method||[]).map(t=>'<p>'+esc(t)+'</p>').join('')+(report.sourceNote?'<p>'+esc(report.sourceNote)+'</p>':'')+(sources.length?'<p>'+sources.join(' · ')+'</p>':'');
    if(report.selection?.criteria)el('heatRules').insertAdjacentHTML('beforeend','<p><b>预选规则</b>　'+esc(report.selection.criteria)+'</p>');
    const d=el('heatDate');d.min=report.dates[0];d.max=report.dates.at(-1);
    results();
  }
  function stockCards(){
    const id=el('heatFilter').value,mode=el('heatQualified').value,allowed=s=>(!id||s.strategy===id)&&(mode!=='qualified'||approved(s.strategy)),stocks=day.candidates.filter(allowed),chartNames=stocks.map(c=>({...c,rule:names[c.strategy],signal:day.date,trade:trades?.get([day.date,c.strategy,c.code].join('|'))}));
    const hold=report.periods.find(p=>p.id==='holdout'),passes=day.candidates.filter(c=>approved(c.strategy));
    el('heatDecision').textContent=hold&&day.date>hold.end?('精选账户当日'+(passes.length?'触发 '+new Set(passes.map(c=>c.code)).size+' 只股票。':'空仓。')+'研究账户共跟踪 '+day.candidates.length+' 笔信号。'):('当日研究账户有 '+day.candidates.length+' 笔信号。留出达标筛选只用于事后对照。');
    const cards=stocks.map(c=>'<article class="cycle-pick"><h4>'+esc(c.name)+' '+esc(c.code)+' <span>'+esc(names[c.strategy])+(batch!=='one'&&!preselected().includes(c.strategy)?' · 对照':'')+' · 第 '+num(c.rank)+' 名</span></h4><p>'+num(c.level)+' 板 · '+esc(c.theme||'市场低位切换')+'</p>'+
      '<p>'+(c.setupDate&&c.setupDate!==day.date?'封板日 '+esc(c.setupDate)+'　':'')+'首封 '+esc(c.first)+'　末封 '+esc(c.last)+'　开板 '+num(c.openCount)+' 次</p>'+
      '<p>成交额 '+num(c.amount/1e8,2)+' 亿元 · 人气百分位 '+num(c.heatPercentile,1)+' / 100（'+num(c.heatUniverse)+' 只主板股）</p>'+
      '<p>节点 '+esc(c.nodeDate)+' · '+esc(c.leaders?.map(s=>s.name+' '+s.code).join('、')||'待核')+'</p>'+(c.reason?'<p>'+esc(c.reason)+'</p>':'')+'<button type="button" class="heat-stock" data-heat-key="'+esc(c.code+'|'+c.strategy)+'">查看个股 K 线</button></article>').join('');
    const notes=report.strategies.filter(s=>!id||s.id===id).map(s=>'<li>'+esc(s.name)+'　'+esc(day.diagnostics?.[s.id])+'</li>').join('');
    el('heatPicks').innerHTML=(cards?'<p class="ix-note">'+stocks.length+' 笔信号 · '+new Set(stocks.map(s=>s.code)).size+' 只股票</p><div class="cycle-picks">'+cards+'</div>':'<p class="iex-empty">'+(mode==='qualified'?'没有同时通过留出胜率、盈亏比、收益与样本门槛的当日信号。':day.status==='ready'?'所选策略当日无入选。':'可核验的策略当日无入选，缺失字段见筛选依据。')+'</p>')+'<details class="ix-stages"><summary>各策略当日筛选依据</summary><ul>'+notes+'</ul></details>';
    const q=new URL(location.href).searchParams,requested=chartNames.find(c=>c.code===q.get('heatStock')&&(!q.has('heatRule')||q.get('heatRule')===c.strategy));
    const initial=requested||chartNames[0];
    window.researchCandles.set(day.date,chartNames,initial?initial.code+'|'+initial.strategy:'hs300');
  }
  function renderDay(){
    const r=day,mb=r.marketBreak,node=r.node,percent=x=>pct(x),delta=r.cycle?.delta;
    const ms=[['主板炸板率',percent(mb?.rate),mb?num(mb.broken)+' 炸板 / '+num(mb.touched)+' 触板（选股宝双池）':'触板分母待核'],['昨日炸板率',percent(r.priorBreakRate),Number.isFinite(delta)?'今日变化 '+num(delta,2)+' 个百分点':''],['沪深 300',pct(r.market?.change),'当日收盘涨跌'],['情绪阶段',r.cycle?.phase||'待核','与前一交易日比较']];
    el('heatMarket').innerHTML='<dl class="cycle-numbers">'+ms.map(([k,v,detail])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd><small>'+esc(detail)+'</small></div>').join('')+'</dl>';
    el('heatNode').innerHTML=node?'<p class="cycle-diagnostics"><b>最近最高板断板</b>　'+esc(node.date)+' · 距今 '+num(node.age)+' 个交易日 · 原高标 '+num(node.previousHeight)+' 板 · '+esc(node.leaders.map(s=>s.name+' '+s.code).join('、'))+'</p>':'<p class="cycle-diagnostics">'+(r.nodeStatus==='none'?'近四个交易日内没有确认的最高板断板节点。':'最高板断板节点待核。')+'</p>';
    el('heatStatus').textContent=(r.quality||[]).join(' ')+(r.observationStatus==='retrospective'?' 当日信号为事后补录。':'');stockCards();
  }
  async function dateView(value,write=true){
    if(!value||!report)return;
    chosen=value;day=null;const current=++seq,days=report.dates,i=days.indexOf(value);
    el('heatDate').value=value;el('heatPrev').disabled=!days.some(d=>d<value);el('heatNext').disabled=!days.some(d=>d>value);
    if(write){const u=new URL(location.href);u.searchParams.delete('heatStock');u.searchParams.delete('heatRule');u.searchParams.set('heatDate',value);history.replaceState(history.state,'',u);}
    el('asof').textContent=value;el('heatStatus').textContent='正在读取当日选股记录…';el('heatRetry').hidden=true;
    for(const part of ['heatMarket','heatNode','heatDecision','heatPicks'])el(part).replaceChildren();
    window.researchCandles.set(value,[]);
    if(i<0){el('heatStatus').textContent='该日期没有本研究的交易日档案，可用上一交易日或下一交易日切换。';return;}
    try{
      const r=await get(batches[batch].days+'/'+value+'.json');if(current!==seq||!visible())return;
      day=r;let noLedger=false;if(r.candidates.length&&!trades){try{await ledger();}catch{noLedger=true;}}
      if(current!==seq||!visible())return;
      renderDay();if(noLedger)el('heatStatus').append(' 当日模拟成交标记暂不可用。');
    }catch{if(current===seq){el('heatStatus').textContent='当日记录读取失败。';el('heatRetry').hidden=false;}}
  }
  async function enter(){
    if(!visible())return;
    const currentRound=roundToken;
    try{
      if(!report){
        const token=roundToken;
        if(!loading)loading=get(batches[batch].file).finally(()=>{if(token===roundToken)loading=null;});
        const next=await loading;if(token!==roundToken)return;
        report=next;if(!visible())return;setup();
      }
      const q=new URL(location.href).searchParams.get('heatDate');
      await dateView(q&&/^\d{4}-\d{2}-\d{2}$/.test(q)&&q>=report.dates[0]&&q<=report.asOf?q:chosen||report.asOf,false);
    }catch{if(currentRound!==roundToken)return;el('heatFinding').textContent='研究报告读取失败。';el('heatRetry').hidden=false;}
  }
  el('heatView').querySelector('.heat-anchor').onclick=e=>{e.preventDefault();el('heatResults').scrollIntoView({block:'start'});};
  el('heatPicks').onclick=e=>{const b=e.target.closest('[data-heat-key]');if(b){const [code,rule]=b.dataset.heatKey.split('|'),u=new URL(location.href);u.searchParams.set('heatStock',code);u.searchParams.set('heatRule',rule);history.replaceState(history.state,'',u);researchCandles.select(b.dataset.heatKey);}};
  el('heatBatch').onchange=e=>{
    roundToken++;seq++;batch=e.target.value;report=day=loading=tradeTask=trades=null;chosen='';
    const u=new URL(location.href);u.searchParams.set('heatBatch',batch);u.searchParams.delete('heatDate');u.searchParams.delete('heatStock');u.searchParams.delete('heatRule');history.replaceState(history.state,'',u);
    for(const id of ['heatSelection','heatStatus','heatMarket','heatNode','heatDecision','heatPicks','heatMethod','heatTables','heatRules'])el(id).replaceChildren();
    el('heatFinding').textContent='正在读取所选研究…';enter();
  };
  el('heatQualified').onchange=()=>{if(day)stockCards();};
  el('heatPeriod').onchange=results;el('heatFilter').onchange=()=>{if(day)stockCards();};el('heatRetry').onclick=()=>report?dateView(chosen):enter();
  el('heatDate').onchange=e=>{if(e.target.validity.valid)dateView(e.target.value);};
  el('heatPrev').onclick=()=>report&&dateView(report.dates.findLast(d=>d<chosen));el('heatNext').onclick=()=>report&&dateView(report.dates.find(d=>d>chosen));el('heatLatest').onclick=()=>report&&dateView(report.asOf);
  el('heatRecent').onclick=()=>{if(!report)return;const f=el('heatFilter').value,qualified=el('heatQualified').value==='qualified',ds=Object.entries(report.signalDates).filter(([id])=>(!f||f===id)&&(!qualified||approved(id))).flatMap(([,dates])=>dates),last=ds.filter(d=>!chosen||d<=chosen).sort().at(-1);if(last)dateView(last);else el('heatStatus').textContent='截至所选日期，当前筛选没有信号日。';};
  const across=new Map();
  async function compareStudies(){
    const box=el('heatAcrossRows');
    box.textContent='正在读取各研究的留出记录…';
    const failed=[];
    await Promise.all(Object.entries(batches).map(async([id,b])=>{
      if(across.has(id))return;
      try{across.set(id,await get(b.file));}catch{failed.push(id);}
    }));
    const rows=[],sort=el('heatSort').value,min=el('heatMinimum').value;
    for(const [id,doc] of across){
      const p=doc.periods.find(p=>p.id==='holdout');
      if(!p)continue;
      for(const s of doc.strategies){
        const h=p.stats[s.id],chosen=id==='one'||(doc.selection?.selected||[]).includes(s.id);
        if(!h||(min!=='all'&&!h.eligibleSample)||(min==='complete'&&!h.completeCoverage))continue;
        rows.push({id,p,s,h,chosen});
      }
    }
    rows.sort((a,b)=>Number.isFinite(b.h[sort])-Number.isFinite(a.h[sort])||
      ((Number.isFinite(a.h[sort])&&Number.isFinite(b.h[sort]))?(sort==='maxDrawdown'?a.h[sort]-b.h[sort]:b.h[sort]-a.h[sort]):0)||a.s.name.localeCompare(b.s.name,'zh-CN'));
    const cols=['策略 / 留出段','平仓笔数','出手胜率','盈亏比','扣费组合收益','最大回撤','命中 / 已结日','入围判定'];
    const buffer=rows.map(({id,p,s,h,chosen})=>{
      const info=chosen&&h.pass?'全部达标':!chosen?'未入围 · 对照':!h.eligibleSample?'样本不足':!h.completeCoverage?'资料有缺口':'未达标';
      const cells=[num(h.closed),pct(h.winRate),Number.isFinite(h.payoff)?num(h.payoff,2)+' 倍':'—',pct(h.netReturn),pct(h.maxDrawdown),num(h.hitDays)+' / '+num(h.settledDays)+'<small>'+pct(h.dateHitRate)+'</small>',info];
      return '<tr><th scope="row"><button class="heat-link" data-batch="'+esc(id)+'">'+esc(s.name)+'</button><small>'+esc(p.start)+' 至 '+esc(p.end)+'</small></th>'+cells.map((v,i)=>'<td data-col="'+cols[i+1]+'">'+v+'</td>').join('')+'</tr>';
    }).join('');
    box.innerHTML='<p class="ix-note">每套策略使用所属研究预先指定的留出段。点击名称可看各段平仓和当日筛选。显示 '+num(rows.length)+' 条。'+(failed.length?'有 '+num(failed.length)+' 组暂时读取失败，可收起后重试。':'')+'</p>'+
      (buffer?'<div class="cycle-period"><div class="table-wrap"><table><thead><tr>'+cols.map(v=>'<th scope="col">'+v+'</th>').join('')+'</tr></thead><tbody>'+buffer+'</tbody></table></div></div>':'<p class="iex-empty">当前条件没有可比较的策略。</p>');
  }
  el('heatAcross').ontoggle=e=>{if(e.target.open)compareStudies();};
  el('heatSort').onchange=compareStudies;el('heatMinimum').onchange=compareStudies;
  el('heatAcrossRows').onclick=e=>{
    const b=e.target.closest('[data-batch]');if(!b)return;
    if(batch!==b.dataset.batch){el('heatBatch').value=b.dataset.batch;el('heatBatch').dispatchEvent(new Event('change'));}
    el('heatResults').scrollIntoView({block:'start'});
  };
  el('heatPopularity').ontoggle=async e=>{
    if(!e.target.open||ranking)return;
    try{const x=await get('popularity.json');ranking=x;el('heatRanking').innerHTML='<p class="ix-note">采集于北京时间 '+esc(x.observedAt.replace('T',' ').slice(0,19))+'。全市场榜单共 '+num(x.fullCount)+' 只，下列为其中前 20 只沪深主板股票，保留原排名。历史回测的人气因子使用当日成交额百分位。</p><ul class="heat-rank-list">'+x.stocks.slice(0,20).map(s=>'<li><strong>#'+num(s.rank)+'</strong>'+esc(s.name)+' '+esc(s.code)+'<br><small>热度 '+num(s.heat)+'</small></li>').join('')+'</ul><a class="ix-note" href="https://eq.10jqka.com.cn/open/api/hot_list/v1/hot_stock/a/day/data.txt" target="_blank" rel="noopener noreferrer">同花顺原榜</a>';}
    catch{el('heatRanking').textContent='本次热榜读取失败，可收起重开。';}
  };
  addEventListener('heat-enter',enter);
  if(visible())enter();
})();
