'use strict';
(() => {
  const get = id => document.getElementById(id);
  const fmt = n => Number.isFinite(n) ? n.toLocaleString('zh-CN') : '—';
  const pct = (v, sign=false, precision=2) => Number.isFinite(v) ? (sign && v>0 ? '+' : '')+(100*v).toFixed(precision)+'%' : '—';
  const counts = row => fmt(row.hitDays)+' / '+fmt(row.settledDays);
  const passes = row => row.settledDays>0 && row.dateHitRate>.60 && row.net>0;
  function periodLabel(p){
    const label=p.name || (p.start.slice(0,4)===p.end.slice(0,4) ? p.start.slice(0,4) : p.start.slice(0,4)+'–'+p.end.slice(0,4));
    return /^\d{4}(?:[–—-]\d{4})?$/.test(label) ? label+' 年' : label;
  }
  function el(tag, text, cls) {
    const node=document.createElement(tag);
    if (text!=null) node.textContent=text;
    if (cls) node.className=cls;
    return node;
  }
  function stack(...nodes) {
    const wrap=el('div');
    wrap.append(...nodes);
    return wrap;
  }
  function table(columns, rows, style=''){
    const t=el('table',null,style);
    const head=t.createTHead().insertRow(),body=t.createTBody();
    for(const label of columns){
      const th=el('th',label);th.scope='col';head.append(th);
    }
    for(const values of rows){
      const tr=body.insertRow();
      for(const value of values){
        const td=tr.insertCell();
        if(value instanceof Node)td.append(value);
        else td.textContent=value;
      }
    }
    return t;
  }
  function options(select, pairs){select.replaceChildren(...pairs.map(([v,t])=>new Option(t,v)));}
  function equityFigure(row){
    const figure=el('figure',null,'study-equity'),series=row.curve;
    if(!series?.length)return figure;
    const values=series.map(p=>p.equity);
    const low=Math.min(1,...values),high=Math.max(1,...values);
    const y=value=>high===low?50:5+90*(high-value)/(high-low);
    const points=values.map((v,i)=>(1000*i/Math.max(1,values.length-1)).toFixed(2)+','+y(v).toFixed(2)).join(' ');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 1000 100');svg.setAttribute('preserveAspectRatio','none');
    svg.setAttribute('role','img');svg.setAttribute('aria-label',row.name+'逐日收盘净值');
    const base=document.createElementNS(svg.namespaceURI,'line');
    for(const [a,v] of Object.entries({x1:0,x2:1000,y1:y(1),y2:y(1)}))base.setAttribute(a,v);
    const line=document.createElementNS(svg.namespaceURI,'polyline');line.setAttribute('points',points);
    svg.append(base,line);
    const precision=3, range=el('div',null,'study-curve-range');
    range.append(el('span',series[0].date),el('span',series.at(-1).date));
    figure.append(el('figcaption','逐日收盘净值 · 起点 1.000　最高 '+high.toFixed(precision)+'　最低 '+low.toFixed(precision)),svg,range);
    return figure;
  }
  async function json(url, options) {
    const res=await pagesFetch(url,options);
    if(!res.ok){
      const body=await res.json().catch(()=>null);
      throw Error(body?.error || 'HTTP '+res.status);
    }
    return res.json();
  }
  function setupDaily({prefix,base,weak=false}){
    const daily=get(prefix+'Daily'), dateLabel=get(prefix+'DailyDate'), dailyNote=get(prefix+'DailyNote'), dailyRows=get(prefix+'DailyRows');
    let selectedDay=null,requestId=0,definitions;
    async function showDaily(){
      const id=++requestId, day=selectedDay;
      dateLabel.textContent=day || '';
      dailyRows.replaceChildren();dailyNote.textContent='';
      if(!daily.open || daily.hidden || !day)return;
      dailyNote.textContent='正在读取 '+day+' 的收盘选股名单…';
      try {
        if(!definitions)definitions=json(base+'-lock').catch(e=>{definitions=null;throw e;});
        const [lock,answer]=await Promise.all([definitions,json(base+'-picks?date='+encodeURIComponent(day),{cache:'no-store'})]);
        if(id!==requestId)return;
        if(answer.date!==day)throw Error('归档日期与所选日期不一致');
        const regime=weak?(answer.weak===true?'弱市日。':answer.weak===false?'非弱市日。':'盘面预热数据不足。'):'';
        dailyNote.textContent=regime+(answer.stockUniverse==='mainboard'?'沪深主板独立排名。':'历史名单保留原排名中的沪深主板股票，空出的名额不递补。')+(answer.sourceNote || '');
        const names=new Map(lock.rules.map(r=>[r.id,r.name]));
        const rows=Object.entries(answer.strategies).map(([strategyId,g])=>{
          const name=names.get(strategyId) || strategyId;
          if(g.available===false)return [name,'—',g.reason || '预热行情不足'];
          const picks=g.picks.filter(Quant.isMainBoard);
          return [name,fmt(picks.length),picks.length?picks.map(r=>r.name+' '+r.code).join('、'):(g.originalCount || g.picks.length)?'该日原始入选股票全部位于主板范围之外':g.reason || '当天没有股票同时满足规则'];
        });
        dailyRows.replaceChildren(table(['盘面策略','主板收盘入选','股票名称与代码 / 筛选结果'],rows));
      }catch(e){if(id===requestId)dailyNote.textContent=e.message;}
    }
    window.addEventListener('all-daily-date',e=>{selectedDay=e.detail.date;showDaily();});
    function visibility(){
      daily.hidden=location.hash!=='#daily';
      if(!selectedDay && !daily.hidden)selectedDay=document.querySelector('[data-ui="date"]')?.value;
      if(!daily.hidden)showDaily();
    }
    daily.ontoggle=showDaily;window.addEventListener('research-view',visibility);visibility();
  }
  window.ResearchStudy={get,fmt,pct,el,table,options,json,equityFigure,setupDaily};
  if (!get('studyControls')) {
    setupDaily({prefix:'study',base:'/api/all/tape-study'});
    setupDaily({prefix:'weakStudy',base:'/api/all/weak-study',weak:true});
    setupDaily({prefix:'payoff',base:'/api/all/payoff',weak:true});
    return;
  }
  function setup(spec){
    const {base,weak,prefix,rootId,contentId,findingId}=spec;
    const documentRoot=get(rootId), finding=get(findingId), content=get(contentId), downloads=base+'-trades.csv';
    const fragment=get('studyControls').content.cloneNode(true);
    const ui={};
    for(const node of fragment.querySelectorAll('[data-part]')){
      ui[node.dataset.part]=node;node.id=prefix+node.dataset.part;
    }
    content.append(fragment);
    ui.Periods.setAttribute('aria-label',weak?'弱市策略检验区间':'盘面策略检验区间');
    for(const [href,label,suffix] of [[base,'下载每日净值与信号日明细','.json'],[downloads,'下载逐笔成交 CSV','.csv'],[base+'-lock','下载冻结规则','-lock.json']]){
      const a=el('a',label);a.href=pagesFile(href);a.download=spec.file+suffix;ui.Downloads.append(a);
    }
    function show(report){
      const periods=report.periods, strategies=report.strategies;
      if(!periods?.length || !strategies?.length || periods.some(p=>strategies.some(s=>!p.rows?.some(r=>r.id===s.id))))throw Error('报告缺少可核对的分段记录');
      const row=(p,id)=>p.rows.find(r=>r.id===id);
      const baselineId=report.baselineId || spec.baseline;
      const candidates=strategies.filter(s=>s.id!==baselineId);
      const net=v=>pct(v,true,weak && v!==0 && Math.abs(v)<.001?4:2);
      const periodPass=r=>passes(r) && (!weak || r.weakSignalDays>0);
      const passCount=s=>periods.filter(p=>periodPass(row(p,s.id))).length;
      const winners=candidates.filter(s=>passCount(s)===periods.length);
      const verdict=r=>weak && r.weakSignalDays===0?'无弱市信号':!r.settledDays?'无已结算日':periodPass(r)?'达标':'未达标';
      const baseName=report.benchmarkName || (weak?'同期基准':'沪深 300');
      const token=s=>s.name+(weak && s.id===baselineId && !s.name.includes('基线')?'（上轮基线）':'');
      function pooled(s){
        const rows=periods.map(p=>row(p,s.id));
        const hitDays=rows.reduce((t,r)=>t+r.hitDays,0), settledDays=rows.reduce((t,r)=>t+r.settledDays,0);
        return {hitDays,settledDays,dateHitRate:settledDays?hitDays/settledDays:null,net:rows.reduce((t,r)=>t+r.net,0)/rows.length,drawdown:Math.min(...rows.map(r=>r.drawdown))};
      }
      if(weak){
        finding.textContent=candidates.length+' 种弱市新策略中，'+winners.length+' 种在全部 '+periods.length+' 段同时达标。'+(winners.length?'全部过线的策略为'+winners.map(s=>s.name).join('、')+'。':'');
      }else{
        finding.textContent=candidates.length+' 种新策略中，'+candidates.filter(s=>passes(pooled(s))).length+' 种的合计日期命中率超过 60%，且各段同额本金的平均扣费收益为正。逐段检验，全段均达标的有 '+winners.length+' 种。';
      }
      ui.DateMetric.textContent=(report.dateMetric || '某信号日所有入选股票已有结论，至少一只已平仓且平仓股票等权平均扣费收益大于零，计作命中一天。')+' 组合收益及最大回撤按每个账户的逐日收盘净值计算。';
      let active='all';
      function comparison(){
        for(const b of ui.Periods.children)b.setAttribute('aria-pressed',String(b.value===active));
        if(active==='all'){
          ui.Scope.textContent=weak
            ? (report.weakDefinition || '')+' 每段从同额现金独立起算，逐格列出日期命中率、命中 / 已结算日、扣费收益和最大回撤。'
            : '每个区间从同额现金独立起算。单元格列出日期命中率、命中天数 / 已结算日、净收益和最大回撤。';
          const rows=strategies.map(s=>[stack(el('strong',token(s)),el('small','达标 '+passCount(s)+' / '+periods.length+' 段')),...periods.map(p=>{
            const r=row(p,s.id);
            const group=stack(el('strong',pct(r.dateHitRate)+' · '+verdict(r),periodPass(r)?'study-pass':''),
              el('small',counts(r)+' 日'),el('small','收益 '+net(r.net)+'　回撤 '+pct(r.drawdown)));
            if(weak)group.append(el('small','弱市入选 '+fmt(r.weakSignalDays)+' 天'));
            return group;
          })]);
          ui.Comparison.replaceChildren(table(['策略',...periods.map(periodLabel)],rows,'study-cross'));return;
        }
        if(active==='combined'){
          ui.Scope.textContent='日期命中率用各段命中天数之和除以已结算信号日之和。每段投入相同初始本金，收益取各段累计净收益的平均值。回撤列取最差单段。预先锁定的达标条件逐段检验。';
          ui.Comparison.replaceChildren(table(['策略','命中 / 已结算日','合计日期命中率','分段平均扣费收益','最差单段回撤','逐段达标'],strategies.map(s=>{
            const r=pooled(s);return [token(s),counts(r),pct(r.dateHitRate),pct(r.net,true),pct(r.drawdown),passCount(s)+' / '+periods.length+' 段'];
          }),'study-detail-table'));return;
        }
        const p=periods.find(x=>x.id===active);
        ui.Scope.textContent=p.start+' 至 '+p.end+'，'+fmt(p.sessions)+' 个交易日'+(weak?'，其中 '+fmt(p.weakSessions)+' 个弱市日':'')+'。每日有效行情 '+fmt(p.minCoverage)+'–'+fmt(p.maxCoverage)+' 只。'+baseName+'同期涨跌 '+pct(p.indexNet,true)+'。';
        const cols=['策略','命中 / 已结算日','日期命中率','扣费收益','最大回撤','有信号日'];
        if(weak)cols.push('弱市有信号日','弱市命中 / 已结算日');
        cols.push('期末未结日','全未成交日','结果');
        ui.Comparison.replaceChildren(table(cols,strategies.map(s=>{
          const r=row(p,s.id);
          const vals=[token(s),counts(r),pct(r.dateHitRate),net(r.net),pct(r.drawdown),fmt(r.signalDays)];
          if(weak)vals.push(fmt(r.weakSignalDays),fmt(r.weakHitDays)+' / '+fmt(r.weakSettledDays));
          return [...vals,fmt(r.unsettledDays),fmt(r.noFillDays),verdict(r)];
        }),'study-detail-table'));
      }
      const tabs=[['all',weak?'逐段对比':'跨区间对比']];
      if(!weak)tabs.push(['combined','三段汇总']);
      tabs.push(...periods.map(p=>[p.id,periodLabel(p)]));
      ui.Periods.replaceChildren();
      for(const [id,label] of tabs){
        const b=el('button',label);b.type='button';b.value=id;b.onclick=()=>{
          active=id;comparison();
          if(periods.some(p=>p.id===id)){ui.AuditPeriod.value=id;days();}
        };ui.Periods.append(b);
      }
      options(ui.AuditPeriod,periods.map(p=>[p.id,periodLabel(p)]));
      options(ui.AuditStrategy,strategies.map(s=>[s.id,token(s)]));
      if(candidates.length)ui.AuditStrategy.value=candidates[0].id;
      if(weak)ui.AuditDayLabel.textContent='盘面日期';
      const auditPeriod=()=>periods.find(p=>p.id===ui.AuditPeriod.value);
      const selected=()=>row(auditPeriod(),ui.AuditStrategy.value);
      function day(){
        const date=ui.AuditDay.value,d=selected().days.find(x=>x.date===date);
        const tape=weak && auditPeriod().sessionsTape?.find(x=>x.date===date);
        const market=tape?'站上自身60日均线的股票占 '+pct(tape.marketBreadth)+'，上涨家数占 '+pct(tape.advancingShare)+'，'+baseName+'当日涨跌 '+pct(tape.indexChange,true)+'。':'';
        if(!d){
          ui.Day.textContent=tape?date+' · '+(tape.weak?'弱市日':'非弱市日')+'。该策略当日入选 0 只。'+market:'本段没有入选日。';return;
        }
        const status=d.hit===true?'命中日':d.hit===false?'未命中日':d.unfilled===d.picks?'全部未成交':'尚未结算';
        ui.Day.textContent=d.date+' · '+status+(weak?' · '+(d.weak?'弱市日':'非弱市日'):'')+'。入选 '+fmt(d.picks)+' 只，平仓 '+fmt(d.closed)+' 只，未成交 '+fmt(d.unfilled)+' 只，持有 '+fmt(d.open)+' 只，待开盘 '+fmt(d.pending)+' 只。已平仓股票等权平均净收益 '+pct(d.meanNet,true)+'。'+market;
        if(weak && d.pickCodes?.length)ui.Day.textContent+=' 当日入选代码 '+d.pickCodes.join('、')+'。';
      }
      function days(){
        const r=selected(), s=strategies.find(x=>x.id===r.id), prior=ui.AuditDay.value;
        const sessions=weak && auditPeriod().sessionsTape || r.days;
        const signalDates=new Set(r.days.map(d=>d.date));
        options(ui.AuditDay,sessions.map(d=>[d.date,d.date+(weak && signalDates.has(d.date)?' · 有入选':'')]));ui.AuditDay.disabled=!sessions.length;
        if(sessions.some(d=>d.date===prior))ui.AuditDay.value=prior;
        else if(r.days.length)ui.AuditDay.value=r.days[0].date;
        ui.Rule.textContent=s.rule+' '+s.exit;
        ui.Samples.textContent='本段入选 '+fmt(r.signals)+' 笔，平仓 '+fmt(r.closed)+' 笔，平均仓位 '+pct(r.meanExposure)+'。'+(weak?'弱市信号日 '+fmt(r.weakSignalDays)+' 天，其中命中 '+fmt(r.weakHitDays)+' / '+fmt(r.weakSettledDays)+' 个已结算日。':'');
        ui.Years.replaceChildren(table(['年度','命中 / 已结算日','组合扣费收益','年内最大回撤'],r.annual.map(a=>[a.year,counts(a),net(a.net),pct(a.drawdown)])));
        if(weak)ui.Years.append(equityFigure(r));
        day();
      }
      ui.AuditDay.onchange=day;ui.AuditPeriod.onchange=ui.AuditStrategy.onchange=days;
      ui.Method.textContent=report.method;ui.Fees.textContent=report.costNote;ui.Limits.textContent=report.limitsNote;
      ui.Sources.replaceChildren();
      for(const p of periods){
        const line=el('p',periodLabel(p)+' · '+p.source+' ');
        if(p.sourceUrl && /^https?:\/\//.test(p.sourceUrl)){
          const link=el('a','行情来源'); link.href=p.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';line.append(link);
        }
        const link=el('a','核对复权、覆盖与原始报价抽查');link.href=pagesFile(base+'-source?period='+encodeURIComponent(p.id));link.target='_blank';link.rel='noopener';line.append(' · ',link);
        ui.Sources.append(line);
      }
      const locked=new Date(report.lockedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
      ui.Sources.append(el('p','规则锁定时间 '+locked+'（北京时间）。'+(weak?(report.reserveNote || ''):'2006 年为新增行情。2007、2013 和 2019 年的部分价格曾用于旧研究的指标预热。六种新规则与三段区间均在查看本轮结果前锁定。')));
      comparison();days();content.hidden=false;
    }
    setupDaily(spec);
    let reportReady;
    function start(){
      if(documentRoot.parentElement.hidden)return;
      if(!reportReady)reportReady=json(base,{cache:'no-store'}).then(show).catch(e=>{
        reportReady=null;finding.textContent='未取得本轮策略报告（'+e.message+'）。';
      });
      return reportReady;
    }
    window.addEventListener('research-view',start);start();
    return start;
  }
  const startWeak=setup({base:'/api/all/weak-study',weak:true,baseline:'breakout',prefix:'weakStudy',rootId:'weak-study',findingId:'weakStudyFinding',contentId:'weakStudyContent',file:'弱市策略分段检验'});
  const startPrevious=setup({base:'/api/all/tape-study',weak:false,baseline:'follow',prefix:'study',rootId:'tape-study',findingId:'tapeStudyFinding',contentId:'tapeStudyContent',file:'盘面策略留出检验'});
  async function openStudyAnchor(){
    const hash=location.hash;
    if(!['#weak-study','#tape-study'].includes(hash))return;
    await Promise.all([startWeak(),startPrevious()]);
    requestAnimationFrame(()=>{if(location.hash===hash)get(hash.slice(1)).scrollIntoView({block:'start'});});
  }
  window.addEventListener('hashchange',openStudyAnchor);openStudyAnchor();
})();
