'use strict';
(() => {
  const {get,fmt,pct,el,table,options,json,equityFigure,setupDaily}=window.ResearchStudy;
  const reportUrl='/api/all/payoff-study';
  const asRatio = value => Number.isFinite(value)?value.toFixed(2)+' 倍':'不可估';
  const signed = value => pct(value,true,Number.isFinite(value) && value!==0 && Math.abs(value)<.001?4:2);
  const payoffAndReturn = r => Number.isFinite(r.payoffRatio) && r.payoffRatio>=2 && r.net>0;
  const joint = r => payoffAndReturn(r) && r.settledDays>0 && r.dateHitRate>.60;
  const periodName = p => p.name || p.id;
  let recheck;
  function getRecheck(){
    if(!recheck)recheck=json('/api/all/payoff-recheck',{cache:'no-store'}).catch(error=>{recheck=null;throw error;});
    return recheck;
  }
  async function showRecheckNote(strategies){
    if(!strategies.length)return;
    const note=get('payoffRecheckNote');
    try{
      const report=await getRecheck();
      const results=strategies.map(s=>{
        const performance=report.periods.map(p=>{
          const row=p.rows.find(r=>r.id===s.id);
          return row?periodName(p)+' 年 '+signed(row.net):null;
        }).filter(Boolean);
        return performance.length?s.name+'在此前研究区间的扣费收益分别为 '+performance.join('，')+'。':'';
      }).filter(Boolean);
      if(!results.length)return;
      note.textContent=results.join(' ');
    }catch(e){note.textContent='已见行情复核暂未取得（'+e.message+'）。';}
    note.hidden=false;
  }
  const dateCounts = r => fmt(r.hitDays)+' / '+fmt(r.settledDays)+' 日';
  function cell(first,...lines){
    const wrap=el('div');
    wrap.append(el('strong',first),...lines.map(line=>el('small',line)));
    return wrap;
  }
  function detailedTable(period){
    return table(['策略','实际盈亏比','单笔平均盈利 / 平均亏损幅度','平仓胜率 · 胜 / 负 / 平','日期命中率 · 命中 / 已结算日','组合扣费收益 / 最大回撤'],period.rows.map(r=>{
      const rate=r.closed>0?r.wins/r.closed:null;
      return [
        r.baseline?cell(r.name,'原策略对照'):r.name,cell(asRatio(r.payoffRatio),fmt(r.closed)+' 笔平仓'),
        cell(pct(r.avgWin)+' / '+pct(r.avgLoss)),
        cell(pct(rate),[r.wins,r.losses,r.flat].map(fmt).join(' / ')),
        cell(pct(r.dateHitRate),dateCounts(r)),
        cell(signed(r.net),'回撤 '+pct(r.drawdown))
      ];
    }),'payoff-detail-table');
  }
  function totals(strategies,periods,meets){
    return strategies.filter(s=>periods.every(p=>meets(p.rows.find(r=>r.id===s.id))));
  }
  function showRuleAudit(report){
    const periodSelect=get('payoffAuditPeriod'),ruleSelect=get('payoffAuditRule'),daySelect=get('payoffAuditDay');
    options(periodSelect,report.periods.map(p=>[p.id,periodName(p)]));
    options(ruleSelect,report.strategies.map(s=>[s.id,s.name]));
    function selectedRow(){
      const period=report.periods.find(p=>p.id===periodSelect.value);
      return period.rows.find(row=>row.id===ruleSelect.value);
    }
    function showDay(){
      const row=selectedRow(),date=daySelect.value;
      const d=row.days.find(day=>day.date===date);
      if(!d){
        get('payoffDay').textContent=date?date+' · 当日入选 0 只。':'该区间暂无归档日线。';
        return;
      }
      const outcome=d.hit===true?'命中日':d.hit===false?'未命中日':d.unfilled===d.picks?'全部未成交':'尚未结算';
      const codes=d.pickCodes?.length?' 入选代码 '+d.pickCodes.join('、')+'。':'';
      get('payoffDay').textContent=date+' · '+outcome+'。入选 '+fmt(d.picks)+' 只，已平仓 '+fmt(d.closed)+' 只，未成交 '+fmt(d.unfilled)+' 只。该批平仓股票等权平均扣费收益 '+signed(d.meanNet)+'。'+codes;
    }
    function update(){
      const row=selectedRow(),rule=report.strategies.find(s=>s.id===ruleSelect.value);
      const currentDay=daySelect.value;
      const signalDates=new Set(row.days.map(d=>d.date)),dates=row.curve.map(point=>point.date);
      options(daySelect,dates.map(d=>[d,d+(signalDates.has(d)?' · 有入选':'')]));
      if(dates.includes(currentDay))daySelect.value=currentDay;
      else if(row.days.length)daySelect.value=row.days[0].date;
      get('payoffRule').textContent=[rule.rule,rule.exit].filter(Boolean).join(' ');
      get('payoffCurve').replaceChildren(el('p','本段 '+fmt(row.signalDays)+' 个入选日，已结算 '+fmt(row.settledDays)+' 日。期末仍持有 '+fmt(row.open)+' 笔，平均仓位 '+pct(row.meanExposure)+'。','caption'),equityFigure(row));
      showDay();
    }
    periodSelect.onchange=ruleSelect.onchange=update;
    daySelect.onchange=showDay;
    update();
    return id=>{periodSelect.value=id;update();};
  }
  function showReport(report){
    const {periods,strategies}=report;
    if(!periods?.length || !strategies?.length || periods.some(p=>strategies.some(s=>!p.rows?.some(r=>r.id===s.id))))throw Error('分段记录不完整');
    const high=totals(strategies,periods,r=>Number.isFinite(r.payoffRatio) && r.payoffRatio>=2);
    const first=totals(strategies,periods,payoffAndReturn),full=totals(strategies,periods,joint);
    const names=list=>list.length?'（'+list.map(s=>s.name).join('、')+'）':'';
    get('payoffFinding').textContent=strategies.length+' 种新策略中，'+high.length+' 种每段盈亏比都达到 2 倍。'+first.length+' 种同时在每段取得正的扣费收益'+names(first)+'。再要求每段日期命中率严格超过 60%，达标 '+full.length+' 种'+names(full)+'。';
    showRecheckNote(first);
    const audit=showRuleAudit(report);
    const tabs=get('payoffPeriods'),comparison=get('payoffTable'),scope=get('payoffScope');
    function showPeriod(id){
      for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.value===id));
      if(id!=='all'){
        const p=periods.find(p=>p.id===id);
        const coverage=Number.isFinite(p.minCoverage)?'，每日 '+fmt(p.minCoverage)+'–'+fmt(p.maxCoverage)+' 只有效报价':'';
        scope.textContent=p.start+' 至 '+p.end+' · '+fmt(p.sessions)+' 个交易日'+coverage+'。盈亏比需同时有盈利和亏损的平仓样本。';
        comparison.replaceChildren(detailedTable(p));
        audit(id);
        return;
      }
      scope.textContent='每段从同额现金独立起算。2 倍为本轮比较线，表示平均盈利幅度达到平均亏损幅度的两倍。';
      const rows=strategies.map(s=>{
        const record=periods.map(p=>p.rows.find(r=>r.id===s.id));
        const label=cell(s.name,'盈亏比与收益达标 '+record.filter(payoffAndReturn).length+' / '+periods.length+' 段',
          '含日期命中达标 '+record.filter(joint).length+' / '+periods.length+' 段');
        return [label,...record.map(r=>{
          const values=cell(asRatio(r.payoffRatio),'收益 '+signed(r.net)+'　回撤 '+pct(r.drawdown),
            '日期命中 '+pct(r.dateHitRate)+' · '+dateCounts(r));
          if(joint(r))values.firstChild.classList.add('study-pass');
          return values;
        })];
      });
      comparison.replaceChildren(table(['策略',...periods.map(periodName)],rows,'study-cross payoff-grid'));
    }
    tabs.replaceChildren();
    for(const [id,label] of [['all','逐段对比'],...periods.map(p=>[p.id,periodName(p)])]){
      const b=el('button',label);b.type='button';b.value=id;b.onclick=()=>showPeriod(id);tabs.append(b);
    }
    const copy=get('payoffMethod');
    copy.replaceChildren(...[report.method,report.selectionNote,report.payoffMetric,report.dateMetric,report.costNote,report.limitsNote,report.reserveNote].filter(Boolean).map(t=>el('p',t)));
    const sources=new Set();
    for(const p of periods){
      if(p.sourceUrl && /^https?:\/\//.test(p.sourceUrl) && !sources.has(p.sourceUrl)){
        const line=el('p',p.source || '行情来源'),a=el('a','原始数据');
        a.href=p.sourceUrl;a.target='_blank';a.rel='noopener noreferrer';line.append(' · ',a);
        copy.append(line);sources.add(p.sourceUrl);
      }
    }
    if(report.lockedAt){
      const locked=new Date(report.lockedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
      copy.append(el('p','规则冻结于 '+locked+'（北京时间）。'));
    }
    showPeriod('all');get('payoffResults').hidden=false;
  }
  function loadOnExpand(id,read,statusId,render){
    const section=get(id),status=get(statusId);
    let pending=false,loaded=false;
    section.addEventListener('toggle',async()=>{
      if(!section.open || loaded || pending)return;
      pending=true; status.textContent='正在读取分段记录…';
      try {render(await read());loaded=true;}
      catch(e){status.textContent='未取得分段记录（'+e.message+'）。';}
      finally{pending=false;}
    });
  }
  loadOnExpand('payoffRecheck',getRecheck,'payoffRecheckScope',report=>{
    if(!report.periods?.length)throw Error('缺少复核区间');
    const control=get('payoffRecheckPeriod');
    options(control,report.periods.map(p=>[p.id,periodName(p)]));
    function show(){
      const p=report.periods.find(p=>p.id===control.value);
      get('payoffRecheckScope').textContent=(p.start && p.end?p.start+' 至 '+p.end+'。':'')+'这些区间已用于此前研究，沿用冻结规则复核。上方独立检验的结果单独统计。';
      get('payoffRecheckTable').replaceChildren(detailedTable(p));
    }
    control.onchange=show;show();
  });
  loadOnExpand('payoffBaselines',()=>json('/api/all/payoff-baselines',{cache:'no-store'}),'payoffOldExample',report=>{
    const studies=report.studies;
    if(!studies?.length)throw Error('缺少历史成交对照');
    const studyChoice=get('payoffOldStudy'),periodChoice=get('payoffOldPeriod');
    const selected=()=>studies.find(s=>s.id===studyChoice.value);
    function show(){
      const study=selected(),period=study.periods.find(p=>p.id===periodChoice.value);
      const example=period.rows.find(r=>r.id==='hammerWeak') || period.rows[0];
      const costOfLoss=example.payoffRatio>0 && example.payoffRatio<1?' 平均一次亏损相当于 '+(1/example.payoffRatio).toFixed(2)+' 笔平均盈利的幅度。':'';
      get('payoffOldExample').textContent=example.name+'在'+periodName(period)+'平均每笔盈利 '+pct(example.avgWin)+'，平均每笔亏损幅度 '+pct(example.avgLoss)+'，实际盈亏比 '+asRatio(example.payoffRatio)+'。该段组合扣费收益 '+signed(example.net)+'。'+costOfLoss;
      get('payoffOldTable').replaceChildren(detailedTable(period));
    }
    function chooseStudy(){
      options(periodChoice,selected().periods.map(p=>[p.id,periodName(p)]));show();
    }
    options(studyChoice,studies.map(s=>[s.id,s.name]));
    const weak=studies.find(s=>s.periods.some(p=>p.rows.some(r=>r.id==='hammerWeak')));
    if(weak)studyChoice.value=weak.id;
    chooseStudy();
    if(weak){
      const mid=weak.periods.find(p=>periodName(p).includes('2002'));
      if(mid){periodChoice.value=mid.id;show();}
    }
    studyChoice.onchange=chooseStudy;periodChoice.onchange=show;
  });
  setupDaily({base:'/api/all/payoff',prefix:'payoff'});
  let loading;
  function start(){
    if(get('universeReport').hidden)return;
    if(!loading)loading=json(reportUrl,{cache:'no-store'}).then(showReport).catch(e=>{
      loading=null;get('payoffFinding').textContent='未取得盈亏比检验报告（'+e.message+'）。';
    });
    return loading;
  }
  async function anchor(){
    if(location.hash!=='#payoff')return;
    await start();
    requestAnimationFrame(()=>{if(location.hash==='#payoff')get('payoff').scrollIntoView({block:'start'});});
  }
  window.addEventListener('research-view',start);
  window.addEventListener('hashchange',anchor);
  start();anchor();
})();
