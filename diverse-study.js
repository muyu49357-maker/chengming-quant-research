'use strict';
(() => {
  const el = id => document.getElementById(id);
  const root = el('diverseView');
  const visible = () => !root.hidden && !el('indexStrategy').hidden;
  const esc = s => escapeHtml(String(s ?? '—'));
  const format = (v, places = 0) => Number.isFinite(v) ? v.toLocaleString('zh-CN', {
    minimumFractionDigits:places, maximumFractionDigits:places
  }) : '—';
  const percent = (v, sign = false) => Number.isFinite(v) ? (sign && v > 0 ? '+' : '') + format(v,2) + '%' : '—';
  const multiple = v => Number.isFinite(v) ? format(v,2) + ' 倍' : '—';
  const labels = {research:'研究段',validation:'验证预选段',holdout2025:'2025 年分段',holdout2026:'2026 年分段',
    holdout:'全主板连续留出',securityHoldout:'时间与证券双隔离',forward:'冻结后逐日观察',securityForward:'冻结后证券隔离账户'};
  const priority = ['holdout','securityHoldout','holdout2025','holdout2026','validation','research','forward','securityForward'];
  const scopes = {
    holdout:'从留出首日空仓起算，资金和持仓跨年连续。',
    securityHoldout:'只在预先隔离的证券子集模拟，日期与连续留出相同，两份账户分别核算。',
    holdout2025:'该年独立起算，年末仍持有的股票按当日可核实价格估值。',
    holdout2026:'该年从空仓重新起算，与跨年连续账户分别核算。',
    validation:'在本段按冻结条件预选策略。预选名单在留出检验前确定。',
    research:'本段用于研究规则。', forward:'只结算冻结后按时归档的收盘信号。',securityForward:'冻结后，预留股票池中的当日归档信号单独模拟。'
  };
  const natural = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  let report, fetching, selectedDate = '', day, serial = 0, periods = [], rules = new Map(), selected = new Set();
  const setOptions = (node, pairs) => node.replaceChildren(...pairs.map(([value,label]) => new Option(label,value)));
  const empty = t => '<p class="iex-empty">'+esc(t)+'</p>';
  function writeParams(changes) {
    const url = new URL(location.href);
    url.searchParams.set('researchTab','diverse');
    for(const [k,v] of Object.entries(changes)) if(v) url.searchParams.set(k,v); else url.searchParams.delete(k);
    history.replaceState(history.state,'',url);
  }
  async function get(path) {
    const r = await pagesFetch('/api/index-strategy/'+path,{cache:'no-cache'});
    if(!r.ok) throw Error('HTTP '+r.status);
    return r.json();
  }
  function four(h) {
    return h?.closed>=30 && h.winRate>60 && h.payoff>=1.5 && h.netReturn>0;
  }
  function confirmed(id,h,p) {
    return selected.has(id) && four(h) && h.pass===true &&
      (p.id==='holdout' && h.confirmatoryPass===true || p.id==='securityHoldout');
  }
  function allowed(id,h,p,mode) {
    switch(mode) {
      case 'selected': return selected.has(id);
      case 'sample': return h.closed>=30;
      case 'win': return h.winRate>60;
      case 'payoff': return h.payoff>=1.5;
      case 'net': return h.netReturn>0;
      case 'pass': return four(h);
      case 'confirmed': return confirmed(id,h,p);
      default: return true;
    }
  }
  function title(p) {return labels[p.id] || p.label || p.id;}
  function statsStatus(id,h,p) {
    if(!h.closed)return '零笔平仓';
    if(h.closed<30)return '样本不足 30 笔';
    if(confirmed(id,h,p))return p.id==='securityHoldout'?'预选 · 双隔离复核达标':'预选 · 留出达标';
    if(four(h))return selected.has(id) ? '本段四项达标' : '对照 · 四项达标';
    return '本段未达标';
  }
  function results() {
    const region=el('dvPeriod').value, filter=el('dvStrategy').value, mode=el('dvCut').value;
    const columns=['策略 / 预选身份','盈利 / 平仓','出手胜率','盈亏比','扣费组合收益','最大回撤','命中日 / 已结日','日期命中率','判定'];
    const sections=periods.filter(p=>!region||p.id===region).map(p=>{
      const rows=[];
      const ordered=[...rules],key=el('dvSort').value;
      if(key)ordered.sort(([a],[b])=>{
        const x=p.stats?.[a]?.[key],y=p.stats?.[b]?.[key];
        if(!Number.isFinite(x)||!Number.isFinite(y))return Number.isFinite(y)-Number.isFinite(x);
        return key==='maxDrawdown'?x-y:y-x;
      });
      for(const [id,rule] of ordered) {
        const h=p.stats?.[id];
        if(!h || (filter && filter!==id) || !allowed(id,h,p,mode))continue;
        const sub=p.id==='research'||p.id==='validation'?'研究候选':selected.has(id)?'验证预选':'固定对照';
        const misses=Array.isArray(h.missingDays)?h.missingDays.length:h.missingDays;
        const fields=[format(h.wins)+' / '+format(h.closed)+(Number.isFinite(h.signals)?'<small>入选 '+format(h.signals)+' 笔</small>':''),percent(h.winRate),multiple(h.payoff),percent(h.netReturn,true),percent(h.maxDrawdown),
          format(h.hitDays)+' / '+format(h.settledDays),percent(h.dateHitRate),esc(statsStatus(id,h,p))+
          (misses>0?'<small>缺 '+format(misses)+' 日输入</small>':'')+(h.unverified>0?'<small>'+format(h.unverified)+' 笔成交待核</small>':'')];
        rows.push('<tr><th scope="row">'+esc(rule.name)+'<small>'+esc(sub)+'</small></th>'+fields.map((v,i)=>
          '<td data-col="'+columns[i+1]+'"'+(i===fields.length-1 && confirmed(id,h,p)?' class="dv-pass"':'')+'>'+v+'</td>').join('')+'</tr>');
      }
      const table=rows.length?'<div class="table-wrap"><table aria-label="'+esc(title(p))+'"><thead><tr>'+
        columns.map(v=>'<th scope="col">'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>':empty('这个区间没有满足当前筛选条件的策略。');
      return '<section class="cycle-period '+(p.id==='holdout'?'holdout':'')+'"><h3>'+esc(title(p))+'</h3><small>'+esc(p.start)+' 至 '+esc(p.end)+
        ' · '+format(p.sessions??p.days)+' 个交易日</small><p class="dv-scope">'+esc(p.scope || scopes[p.id] || '')+'</p>'+table+'</section>';
    });
    el('dvRows').innerHTML=sections.join('') || empty('近五年内没有该研究可核实的分段结果。');
    window.diverseEquity?.sync(region,filter);
  }
  function yearly() {
    const years=periods.filter(p=>/^holdout[0-9]{4}$/.test(p.id)).sort((a,b)=>a.start.localeCompare(b.start));
    if(years.length<2){el('dvYearly').replaceChildren();return;}
    const byRule=[...rules].map(([id,s])=>({id,s,count:years.filter(y=>four(y.stats[id])).length})).sort((a,b)=>b.count-a.count);
    const names=byRule.filter(s=>s.count===years.length).map(s=>s.s.name+'（'+(selected.has(s.id)?'验证预选':'对照')+'）');
    const header=['策略','预选身份','达标年数',...years.map(p=>p.start.slice(0,4))];
    const rows=byRule.map(({id,s,count})=>{
      const fields=[selected.has(id)?'验证预选':'固定对照',format(count)+' / '+format(years.length),...years.map(p=>{
        const h=p.stats[id];return !h?'无档案':four(h)?h.pass?'四项达标':'四项达标 · 覆盖待核':h.closed<30?'平仓不足 30 笔':'未达四项';
      })];
      return '<tr><th scope="row">'+esc(s.name)+'</th>'+fields.map((v,i)=>'<td data-col="'+header[i+1]+'">'+esc(v)+'</td>').join('')+'</tr>';
    }).join('');
    el('dvYearly').innerHTML='<details class="ix-stages"><summary><b>逐年稳定性</b>　'+(names.length?'每年均达四项的有 '+esc(names.join('、')):'没有策略在两个年度都达到四项')+
      '</summary><p class="ix-note">每个年度独立从现金起算。达标年数按平仓至少 30 笔及三项收益指标计数，资料缺口单列。</p><div class="cycle-period"><div class="table-wrap"><table><thead><tr>'+
      header.map(v=>'<th scope="col">'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div></div></details>';
  }
  function setup() {
    rules=new Map(report.strategies.map(s=>[s.id,s]));
    selected=new Set(report.selection?.selected || []);
    const future=report.forward,mirror=report.securityForward || future?.security ||
      (future?.securityStats?{...future,stats:future.securityStats}:null);
    periods=[...report.periods,...(future?.days>0?[{...future,id:'forward'}]:[]),
      ...(mirror?.days>0&&Object.keys(mirror.stats||{}).length?[{...mirror,id:'securityForward'}]:[])].sort((a,b)=>{
      const key=p=>priority.includes(p.id)?priority.indexOf(p.id):priority.length;
      return key(a)-key(b);
    });
    const query=new URL(location.href).searchParams;
    const ruleOptions=[['','全部策略'],...report.strategies.map(s=>[s.id,s.name])];
    setOptions(el('dvStrategy'),ruleOptions);
    setOptions(el('dvDailyStrategy'),ruleOptions);
    if(rules.has(query.get('diverseRule')))el('dvDailyStrategy').value=query.get('diverseRule');
    if(query.get('diversePool')==='security')el('dvPool').value='security';
    setOptions(el('dvPeriod'),[...periods.map(p=>[p.id,title(p)]),['','全部区间']]);
    const hold=periods.find(p=>p.id==='holdout'),sec=periods.find(p=>p.id==='securityHoldout');
    el('dvPeriod').value=periods.some(p=>p.id===query.get('diversePeriod'))?query.get('diversePeriod'):hold?'holdout':'';
    const primary=hold?report.strategies.filter(s=>confirmed(s.id,hold.stats[s.id],hold)):[];
    const secondary=sec?report.strategies.filter(s=>confirmed(s.id,sec.stats[s.id],sec)):[];
    const primaryNote=!hold?'当前五年内缺少连续留出数据。':primary.length?
      '全主板连续留出有 '+primary.length+' 套验证预选策略正式达标：'+primary.map(s=>s.name).join('、')+'。':
      '全主板连续留出没有验证预选策略正式达标。';
    const secondaryNote=!sec?'当前窗口没有证券隔离账户的复核记录。':secondary.length?
      '时间与证券双隔离另有 '+secondary.map(s=>s.name).join('、')+' 通过复核。':'时间与证券双隔离账户暂无预选策略通过复核。';
    el('dvFinding').textContent=primaryNote+' '+secondaryNote;
    el('dvRange').textContent=(report.windowStart||report.dates[0])+' 至 '+report.asOf+' · 收盘行情回放 · '+format(rules.size)+' 套规则';
    el('dvEvidence').innerHTML=[hold,sec].filter(Boolean).map(p=>{
      const passed=report.strategies.filter(s=>confirmed(s.id,p.stats[s.id],p));
      const refs=report.strategies.filter(s=>!selected.has(s.id)&&four(p.stats[s.id]));
      return '<article><strong>'+esc(title(p))+'</strong><p>'+(selected.size?'预选达标 '+format(passed.length)+' / '+format(selected.size)+' 套':'验证段无人入围')+
        (refs.length?' · '+format(refs.length)+' 套对照满足四项指标':'')+'</p><small>'+esc(p.start)+' 至 '+esc(p.end)+' · '+format(p.sessions)+' 日</small></article>';
    }).join('');
    yearly();
    const selectedNames=[...selected].map(id=>rules.get(id)?.name||id);
    el('dvSelection').textContent='验证预选'+(selectedNames.length?'为 '+selectedNames.join('、'):'没有策略入围，精选账户保持现金')+
      '。同时筛选至少 30 笔平仓、出手胜率 >60%、盈亏比 ≥1.50 倍、扣费组合收益为正。留出达标还须该段资料完整、成交可核实。';
    el('dvValidation').textContent=(report.validationNote || '')+
      (report.forward && !report.forward.days?' 冻结后尚无已归档的独立观察日。':'');
    const c=report.coverage||{};
    const numbers=[['有日档',c.days,' 天'],['主研究账户入选',c.mainSignals,' 笔'],['证券隔离账户入选',c.mirrorSignals,' 笔'],
      ['预留证券',c.isolatedSecurities,' 只'],['价格衔接冲突',c.conflictingBridges,' 行']];
    const coverage=numbers.filter(([,v])=>Number.isFinite(v)).map(([k,v,unit])=>k+' '+format(v)+unit).join('，');
    const sources=(report.sources||[]).filter(s=>/^https?:\/\//.test(s.url||'')).map(s=>'<a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.name)+'</a>');
    el('dvRules').innerHTML='<p>历史股票简称可能采用资料库最新简称，按当日证券代码核对。</p>'+(report.selection?.criteria?'<p>'+esc(report.selection.criteria)+'</p>':'')+
      '<ul>'+report.strategies.map(s=>'<li><b>'+esc(s.name)+'</b>　'+esc(s.rule)+'</li>').join('')+'</ul>'+
      (report.method||[]).filter(m=>m!==report.selection?.criteria).map(m=>'<p>'+esc(m)+'</p>').join('')+(report.sourceNote?'<p>'+esc(report.sourceNote)+'</p>':'')+
      (coverage?'<p>'+esc(coverage)+'。</p>':'')+(sources.length?'<p>'+sources.join(' · ')+'</p>':'');
    el('dvDate').min=report.dates[0];el('dvDate').max=report.asOf;
    window.diverseEquity?.setup(report,periods.map(p=>({...p,label:title(p)})));
    el('dvBody').hidden=false;el('dvStatus').hidden=true;el('dvRetry').hidden=true;results();
  }
  const metricNames={change:'当日涨跌幅',ret5:'近 5 日收益',ret20:'近 20 日收益',ret60:'近 60 日收益',
    volatility:'波动率',vol20:'近 20 日波动',turnover:'换手率',volumeRatio:'量比',amount:'成交额',
    pb:'市净率',pe:'市盈率',peTtm:'滚动市盈率',ps:'市销率',psTtm:'滚动市销率',dividendYield:'股息率',
    breadth:'上涨家数占比',ma20:'20 日均线',ma60:'60 日均线',gap:'开盘缺口'};
  function announcement(url) {
    if(typeof url!=='string')return '';
    try{
      const link=new URL(url);
      if(link.origin!=='https://static.cninfo.com.cn'||link.username||link.password||
        !/^\/finalpage\/[0-9]{4}-[0-9]{2}-[0-9]{2}\/[0-9]+\.pdf$/i.test(link.pathname))return '';
      return '<p><a href="'+esc(link.origin+link.pathname)+'" target="_blank" rel="noopener noreferrer">查看原公告</a></p>';
    }catch{return '';}
  }
  function metricText(metrics,reason) {
    if(!metrics || typeof metrics!=='object')return '';
    return Object.entries(metrics).filter(([k,v])=>(metricNames[k]||/[\u3400-\u9fff]/.test(k)) && Number.isFinite(v) && !String(reason||'').includes(k)).slice(0,5)
      .map(([k,v])=>(metricNames[k]||k)+' '+(k==='amount'?format(v/1e8,2)+' 亿元':format(v,2))).join(' · ');
  }
  function coverageText(d) {
    const facts=[];
    const obs={forward:'收盘后及时留档的前向信号',historical:'历史行情逐日回放',retrospective:'事后补看，未计入前向成绩',
      missing:'缺少当日完整归档',live:'收盘后留档'};
    if(d.observationStatus && obs[d.observationStatus])facts.push(obs[d.observationStatus]);
    else if(d.date<=(report.frozenAfter||report.researchFrozenAfter||report.asOf))facts.push('历史行情逐日回放');
    if(d.recordedAt)facts.push('归档于 '+String(d.recordedAt).replace('T',' '));
    if(d.status==='partial')facts.push('部分策略输入不全');
    if(d.status==='missing')facts.push('本日缺少可核验的完整行情');
    if(Array.isArray(d.quality))facts.push(...d.quality.filter(v=>typeof v==='string'));
    else if(typeof d.quality==='string')facts.push(d.quality);
    return facts.join('。');
  }
  function drawDay() {
    if(!day)return;
    const id=el('dvDailyStrategy').value, security=el('dvPool').value==='security', pre=el('dvDailyRole').value==='selected';
    const chosen=security?day.securityCandidates:day.candidates;
    const p=periods.find(p=>p.id==='securityHoldout');
    const securityAvailable=security && (day.securityMarket || p && selectedDate>=p.start && selectedDate<=p.end);
    const stocks=(Array.isArray(chosen)?chosen:[]).filter(s=>(!id||s.strategy===id)&&(!pre||selected.has(s.strategy)));
    const dedicated=security && day.securityMarket;
    const market=dedicated || day.market || {};
    const scope=security && !dedicated ? '主研究池' : '';
    const info=[['沪深 300 收盘',format(market.close,2)],['指数当日涨跌',percent(market.change,true)],['指数 60 日均线',format(market.ma60,2)],
      [scope+'上涨家数占比',percent(market.breadth)],[scope+'昨日上涨占比',percent(market.priorBreadth)],[scope+'可筛证券',Number.isFinite(market.eligible)?format(market.eligible)+' 只':'—']];
    el('dvMarket').innerHTML='<dl class="cycle-numbers">'+info.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>';
    el('dvDayStatus').textContent=coverageText(day);
    const primary=periods.find(p=>p.id==='holdout');
    const early=primary&&day.date<primary.start;
    el('dvDayScope').textContent=(security?'证券隔离账户':early?'开发或验证账户':'主研究账户')+' · '+format(stocks.length)+' 笔信号，'+format(new Set(stocks.map(s=>s.code)).size)+' 只股票。'+
      (pre&&early?'这里按后来的验证预选名单复看，所选日期当时尚未完成预选。':'');
    if(!stocks.length) {
      const reason=security&&!securityAvailable?'所选日期不在证券双隔离检验区间。':day.status==='missing'?'当日档案不完整，无法判定是否有信号。':
        day.status==='partial'?'该条件下未见可核实的信号，缺档策略未计为零信号。':'当前条件下，当日没有模拟入选。';
      el('dvPicks').innerHTML=empty(reason);
    } else {
      el('dvPicks').innerHTML='<div class="cycle-picks">'+stocks.map((c,n)=>{
        const role=early?'研究候选':selected.has(c.strategy)?'验证预选':'固定对照';
        const detail=metricText(c.metrics,c.reason);
        const code=esc(c.code),name=esc(c.name||c.code);
        return '<article class="cycle-pick"><h4><button type="button" class="dv-stock" data-pick="'+n+'" aria-label="查看'+name+' '+code+' 日 K 线">'+name+' '+code+'</button><span>'+
          esc(rules.get(c.strategy)?.name||c.strategy)+' · '+role+' · 第 '+format(c.rank)+' 名</span></h4><p>收盘 '+format(c.close,2)+' 元 · 涨跌 '+percent(c.change,true)+'</p>'+
          (c.reason?'<p>'+esc(c.reason)+'</p>':'')+(detail?'<p class="dv-scope">'+esc(detail)+'</p>':'')+announcement(c.sourceUrl)+'<button type="button" class="dv-compare" data-compare="'+esc(c.strategy)+'">查看策略分段成绩</button></article>';
      }).join('')+'</div>';
      for(const b of el('dvPicks').querySelectorAll('[data-compare]'))b.onclick=()=>{
        el('dvStrategy').value=b.dataset.compare;
        const desired=security?'securityHoldout':early?(periods.find(p=>['research','validation'].includes(p.id)&&p.start<=selectedDate&&selectedDate<=p.end)?.id):'holdout';
        if(desired)el('dvPeriod').value=desired;
        el('dvCut').value='all';results();
        el('dvRows').scrollIntoView({block:'start'});
      };
      for(const b of el('dvPicks').querySelectorAll('[data-pick]'))b.onclick=()=>{
        const c=stocks[Number(b.dataset.pick)],t=c.trade||{},d=day.date;
        const entered=natural(t.entryDate) && (t.entryShares==null || Number(t.entryShares)>0) && !['unfilled','pending','unverified'].includes(t.status);
        const exited=entered && natural(t.exitDate) && ['closed','closedUnverified'].includes(t.status);
        const trade={entryDate:entered?t.entryDate:null,exitDate:exited?t.exitDate:null,reason:t.reason,
          netPct:t.status==='closed'&&Number.isFinite(t.netPct)?t.netPct:null,quoteGap:t.status==='closedUnverified',
          open:t.entryOpenRaw,limit:t.entryLimitRaw,
          cancelled:t.status==='unfilled'&&natural(t.orderDate),orderDate:t.orderDate};
        window.researchCandles.open(d,{code:c.code,name:c.name||c.code,strategy:c.strategy,rule:rules.get(c.strategy)?.name,signal:d,trade});
      };
    }
    const diagnostics=(security?day.securityDiagnostics:day.diagnostics)||{};
    const coverage=(security?day.securityCoverage:day.coverage)||{};
    const items=Object.entries(diagnostics).filter(([sid,value])=>(!id||sid===id)&&(!pre||selected.has(sid))&&typeof value==='string');
    el('dvDiagnostics').innerHTML=items.length?'<details class="ix-stages"><summary>各策略当日筛选与资料覆盖</summary><ul>'+
      items.map(([sid,n])=>{
        const c=coverage[sid];
        const size=Number.isFinite(c?.available)&&Number.isFinite(c?.universe)?'　可用输入 '+format(c.available)+' / '+format(c.universe)+' 只。':'';
        return '<li><b>'+esc(rules.get(sid)?.name||sid)+'</b>　'+esc(n)+size+'</li>';
      }).join('')+'</ul></details>':'';
  }
  async function loadDay(value,write=false) {
    if(!value || !report)return;
    const ticket=++serial;
    day=null;selectedDate=value;
    el('dvDate').value=value;el('asof').textContent=value;
    el('dvPrev').disabled=!report.dates.some(d=>d<value);el('dvNext').disabled=!report.dates.some(d=>d>value);
    el('dvLatest').disabled=value===report.asOf;el('dvDayRetry').hidden=true;
    for(const field of ['dvMarket','dvDayScope','dvPicks','dvDiagnostics'])el(field).replaceChildren();
    if(write)writeParams({diverseDate:value});
    if(!report.dates.includes(value)){
      el('dvDayStatus').textContent='这个日期没有本研究的收盘选股档案，可用上一交易日或下一交易日切换。';return;
    }
    el('dvDayStatus').textContent='正在读取当日收盘信号…';
    try {
      const next=await get('diverse-days/'+value+'.json');
      if(ticket!==serial||!visible())return;
      if(next.date!==value)throw Error('日档日期不匹配');
      day=next;drawDay();
    } catch(e) {
      if(ticket!==serial||!visible())return;
      el('dvDayStatus').textContent='当日记录读取失败（'+e.message+'）。';el('dvDayRetry').hidden=false;
    }
  }
  async function enter() {
    if(!visible())return;
    try{
      if(!report) {
        if(!fetching)fetching=get('diverse.json').finally(()=>{fetching=null;});
        const next=await fetching;
        if(!visible())return;
        if(!next.strategies?.length || !Array.isArray(next.periods) || !next.dates?.length)throw Error('报告缺少股票池或交易日');
        report=next;setup();
      }
      const date=new URL(location.href).searchParams.get('diverseDate');
      await loadDay(natural(date)?date:selectedDate||report.asOf);
    } catch(e) {
      if(!visible())return;
      el('dvStatus').hidden=false;el('dvStatus').textContent='多策略报告暂时无法读取（'+e.message+'）。';el('dvRetry').hidden=false;
    }
  }
  el('dvToDaily').onclick=()=>el('dvDaily').scrollIntoView({block:'start'});
  el('dvRetry').onclick=enter;
  el('dvDayRetry').onclick=()=>loadDay(selectedDate);
  el('dvStrategy').onchange=results;el('dvCut').onchange=results;el('dvSort').onchange=results;
  el('dvPeriod').onchange=()=>{writeParams({diversePeriod:el('dvPeriod').value});results();};
  el('dvDate').onchange=e=>{if(natural(e.target.value))loadDay(e.target.value,true);};
  el('dvLatest').onclick=()=>{if(report)loadDay(report.asOf,true);};
  el('dvPrev').onclick=()=>{if(report)loadDay(report.dates.findLast(d=>d<selectedDate),true);};
  el('dvNext').onclick=()=>{if(report)loadDay(report.dates.find(d=>d>selectedDate),true);};
  el('dvDailyStrategy').onchange=()=>{writeParams({diverseRule:el('dvDailyStrategy').value});drawDay();};
  el('dvPool').onchange=()=>{writeParams({diversePool:el('dvPool').value});drawDay();};
  el('dvDailyRole').onchange=drawDay;
  el('dvRecent').onclick=()=>{
    if(!report)return;
    const security=el('dvPool').value==='security',id=el('dvDailyStrategy').value,pre=el('dvDailyRole').value==='selected';
    const dates=Object.entries((security?report.securitySignalDates:report.signalDates)||{}).filter(([sid])=>(!id||id===sid)&&(!pre||selected.has(sid)))
      .flatMap(([,ds])=>ds).filter(d=>d<=selectedDate && d>=report.dates[0]).sort();
    if(dates.length)loadDay(dates.at(-1),true);
    else el('dvDayStatus').textContent='截至所选日期，当前股票池和策略没有已归档的信号日。';
  };
  addEventListener('diverse-enter',enter);
  if(visible())enter();
})();
