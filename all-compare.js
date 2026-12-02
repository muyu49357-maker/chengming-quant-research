/* A preselected model's independent test is kept separate from development trials. */
(() => {
  'use strict';
  const palette={gap:'#6a6988',rsi2:'#6f4cc4',hammer:'#b16c26',pullback:'#227d74',tail:'#3566b1',index:'#a1a7b3'};
  let longReport;
  let report,phase='holdout',drawdown=false;
  const pct=(v,sign=false)=>Number.isFinite(v)?(sign && v>0?'+':'')+(100*v).toFixed(2)+'%':'—';
  const verdict=(r,base)=>r.id===base.id?'基线':r.qualifies?'通过':'未通过';
  const num=v=>Number.isFinite(v)?v.toLocaleString('zh-CN'):'—';
  const esc=escapeHtml;
  const tag=id=>'<i class="strategy-dot" style="--series:'+palette[id]+'"></i>';
  const stat=(label,value,note)=>'<article><span>'+label+'</span><b>'+esc(value)+'</b><small>'+esc(note)+'</small></article>';
  const table=(titles,body)=>'<table><thead><tr>'+titles.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+body.join('')+'</tbody></table>';
  function summary(){
    const h=report.holdout, p=h.choices.find(r=>r.id===h.primary.id && r.exit===h.primary.exit);
    $('primaryNote').textContent=p.name+' · '+p.exitName+' · '+h.start+' 至 '+h.end;
    $('primaryStats').innerHTML=[
      stat('扣费后胜率',pct(p.win),num(p.wins)+' 笔盈利 / '+num(p.count)+' 笔已结束'),
      stat('组合净收益',pct(p.net,true),'同期基线 '+pct(h.base.net,true)),
      stat('最大回撤',pct(p.drawdown),'同期基线 '+pct(h.base.drawdown)),
      stat('联合验收',p.qualifies?'通过':'未通过','入场、退出方式均由开发期锁定')
    ].join('');
    const reasons=[];
    if(!(p.win>.60))reasons.push('胜率未超过 60%');
    if(!(p.win>h.base.win))reasons.push('胜率未超过同期基线');
    if(!(p.net>0 && p.net>h.base.net))reasons.push('收益未同时达到正收益和超过基线');
    if(!(p.drawdown>=h.base.drawdown))reasons.push('最大回撤深于基线');
    if(p.count<100||p.closedSignalDays<20)reasons.push('已结束样本不足');
    $('primaryConclusion').textContent=p.qualifies?'主策略在这段独立历史行情中同时通过胜率、收益、回撤与样本量门槛。':'主策略未通过的项目：'+reasons.join('、')+'。';
    const others=h.choices.filter(r=>r.id!==p.id && r.qualifies);
    if(others.length)$('primaryConclusion').textContent+=' 同期达到全部门槛的对照候选有'+others.map(r=>r.name).join('、')+'。';
    window.allReportEnd=[window.allReportEnd||"",h.end].sort().at(-1);
    window.allPrimaryId=window.riskWinner?'risk':(h.choices.find(r=>r.qualifies)?.id || p.id);
    window.dispatchEvent(new Event('all-primary-ready'));
    if(selectedView==='overview')$('asof').textContent=window.allReportEnd;
    const trials=report.development.alternatives;
    $('trialsAll').innerHTML=table(['入场策略','退出方式','胜率','净收益','最大回撤','已结束'],trials.map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+esc(r.exitName)+'</td><td>'+pct(r.win)+'</td><td>'+pct(r.net,true)+'</td><td>'+pct(r.drawdown)+'</td><td>'+num(r.count)+'</td></tr>'));
  }
  function summarizeAcrossPeriods(){
    if(!longReport || !report)return;
    const s=report.holdout.choices.find(r=>r.qualifies);
    if(!s)return;
    const other=longReport.choices.find(r=>r.id===s.id && r.exit===s.exit);
    if(other)$('firstRobustness').textContent=s.name+'在 2021 年胜率 '+pct(s.win)+'、收益 '+pct(s.net,true)+'、最大回撤 '+pct(s.drawdown)+'；相同规则在 2014–2018 年胜率 '+pct(other.win)+'、收益 '+pct(other.net,true)+'、最大回撤 '+pct(other.drawdown)+'。';
  }
  function render(){
    if(!report)return;
    const p=report[phase], cov=report.periodCoverage[phase], primary=p.primary;
    const main=p.choices.find(r=>r.id===primary.id);
    const choices=[main,...p.choices.filter(r=>r!==main),p.base];
    $('holdTab').classList.toggle('on',phase==='holdout');$('devTab').classList.toggle('on',phase==='development');
    $('allRange').textContent=p.start+' 至 '+p.end+' · '+p.dates.length+' 个交易日 · 各策略从同一初始净值独立回放';
    $('allResults').innerHTML=choices.map(r=>'<tr class="'+(r===main?'primary-row':'')+'"><td><strong>'+tag(r.id)+' '+esc(r.name)+'</strong><small>'+esc(r.exitName)+(r===main?' · 事先选定':r===p.base?' · 同期基线':' · 对照候选')+'</small></td><td>'+pct(r.win)+'</td><td class="'+color(r.net)+'">'+pct(r.net,true)+'</td><td>'+pct(r.drawdown)+'</td><td>'+num(r.wins)+' / '+num(r.count)+'</td><td>'+pct(r.meanExposure)+'</td><td>'+verdict(r,p.base)+'</td></tr>').join('')+'<tr><td><strong>沪深 300</strong><small>价格指数</small></td><td>—</td><td>'+pct(p.benchmark.net,true)+'</td><td>'+pct(p.benchmark.drawdown)+'</td><td>—</td><td>—</td><td>—</td></tr>';
    $('allGuard').textContent='联合门槛：扣费胜率超过 60% 且高于同期跳空回补基线，收益为正且超过基线，最大回撤绝对值不高于基线。至少 100 笔已结束、覆盖 20 个不同信号日。';
    $('auditAll').innerHTML=table(['选股策略','平均盈利笔','平均亏损笔','信号总数','模拟建仓','资金不足','开盘受限 / 无行情','期末持有 / 待开盘'],choices.map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+pct(r.avgWin,true)+'</td><td>'+pct(r.avgLoss==null?null:-r.avgLoss)+'</td><td>'+num(r.signals)+'</td><td>'+num(r.opened)+'</td><td>'+num(r.noCash)+'</td><td>'+num(r.limitBlocked)+' / '+num(r.noQuote)+'</td><td>'+num(r.open)+' / '+num(r.pending)+'</td></tr>'));
    $('coverageAll').textContent='所选区间共 '+num(cov.symbols)+' 只有日线，单日可用 '+num(cov.min)+'–'+num(cov.max)+' 只，末日 '+num(cov.last)+' 只。';
    $('dataQualityAll').textContent='按历史交易日纳入当时有有效行情的 A 股，保留期内退出的股票。北交所自 2021-11-15 开市起纳入。停牌、日线缺失和指标预热不足分别影响成交与信号覆盖。';
    const coverageMeta=report.coverage?.coverageMeta;
    const census=coverageMeta?.dates?.find(d=>d.date===p.end);
    if(census)$('coverageAll').textContent+=' 该日上市名录计 '+num(census.listed)+' 只，有效日线 '+num(census.quoted)+' 只。';
    if(coverageMeta){
      const year=coverageMeta.years?.[p.end.slice(0,4)];
      if(year)$('dataQualityAll').textContent+=' 末日有效行情分布：沪市 '+num(year.yearEndQuoted.SH)+' 只、深市 '+num(year.yearEndQuoted.SZ)+' 只'+(year.yearEndQuoted.BJ?'、北交所 '+num(year.yearEndQuoted.BJ)+' 只':'')+'。';
      $('dataQualityAll').textContent+=' '+(coverageMeta.limitsNote||'涨跌停价根据当日可得的板块和 ST 状态估算。');
    }
    $('allCurveSub').textContent='以 1 为初始净值，现金按零收益计，未平仓按可得收盘估值。';
    $('allLegend').innerHTML=[...choices,{id:'index',name:'沪深 300'}].map(s=>'<span>'+tag(s.id)+esc(s.name)+'</span>').join('');
    plot();
  }
  function plot(){
    if(!report || !$('allPlot').clientWidth)return;
    const p=report[phase],holder=$('allPlot'),dates=p.dates;
    const sets=[p.base,...p.choices,{id:'index',name:'沪深 300',curve:p.benchmark.curve}].map(s=>{
      let peak=1;
      const points=s.curve.map(({equity})=>{peak=Math.max(peak,equity);return drawdown?equity/peak-1:equity;});
      return {id:s.id,name:s.name,points};
    });
    const values=sets.flatMap(s=>s.points);
    const w=holder.clientWidth,h=holder.clientHeight,left=51,right=w-12,top=12,bottom=h-27;
    const low=Math.min(...values),high=Math.max(...values),pad=Math.max(.004,(high-low)*.05),min=low-pad,max=drawdown?0:high+pad;
    const x=i=>left+(right-left)*i/Math.max(1,dates.length-1),y=v=>top+(max-v)*(bottom-top)/(max-min);
    const format=v=>drawdown?pct(v):v.toFixed(3);
    let chart='';
    for(let j=0;j<5;j++){
      const v=min+(max-min)*j/4;
      chart+='<line x1="'+left+'" x2="'+right+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#e2e2ea" stroke-dasharray="3 4"/><text x="'+(left-6)+'" y="'+(y(v)+4)+'" text-anchor="end">'+format(v)+'</text>';
    }
    for(let j=0;j<5;j++){
      const i=Math.round(j*(dates.length-1)/4);
      chart+='<text x="'+x(i)+'" y="'+(h-5)+'" text-anchor="'+(j===0?'start':j===4?'end':'middle')+'">'+dates[i].slice(5)+'</text>';
    }
    for(const s of sets){
      const path=s.points.map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1)).join(' ');
      chart+='<path d="'+path+'" fill="none" stroke="'+palette[s.id]+'" stroke-width="2" '+(s.id==='index'?'stroke-dasharray="4 4"':'')+'/>';
    }
    holder.innerHTML='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="全 A 组合'+(drawdown?'回撤':'净值')+'走势">'+chart+'</svg><div class="tooltip" hidden></div>';
    const tip=holder.querySelector('.tooltip');
    holder.onpointermove=e=>{const at=e.clientX-holder.getBoundingClientRect().left;
      const i=Math.round(Math.min(1,Math.max(0,(at-left)/(right-left)))*(dates.length-1));
      tip.textContent=[dates[i],...sets.map(s=>s.name+' '+format(s.points[i]))].join('\n');
      tip.hidden=false;tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,at+6))+'px';};
    holder.onpointerleave=()=>{tip.hidden=true;};
    $('riskTab').classList.toggle('on',drawdown);$('equityTab').classList.toggle('on',!drawdown);
  }
  function method(){
    if(!report)return;
    const names=report.strategies.map(s=>'<p><b>'+esc(s.name)+'</b>　'+esc(s.rule)+'</p>').join('');
    modal('如何验证 60% 胜率','<p>四种新入场规则各配八种退出，共 32 个开发组合。只用 2020 年成绩为每种入场选定一种退出方式，再从中锁定唯一主策略。2021 年独立验收从空仓起算，不带入开发期持仓。</p><p>每个交易日收盘确认全部信号，次日开盘模拟，当日新仓上限为前一日收盘净值的 10%，在全部命中股中均分。资金不足、缺行情、开盘受限会记录，无补位。平仓后才计胜率，期末持仓计入净值。停牌按最近收盘估值，遇到已确认退市且无可用结算价的持仓按零核销。</p><p>双边合计成本 0.31%，按比例模拟费用与滑点。模拟允许可分割份额，未逐笔执行整手、最低佣金及市场冲击。限价止盈可提高盈利笔数，同时可能扩大单笔亏损相对于单笔盈利的幅度。日线仅能近似成交，触价须严格穿过限价一个价格档，建仓当日不卖。</p>'+names+'<p>同期基线为旧跳空回补规则在扩大的历史股票池上重跑。股票日线采用历史交易档，覆盖信息以实际有效日线计。<a href="https://huggingface.co/datasets/feilongfl/stock_tushare_daily" target="_blank" rel="noopener">日线归档</a></p>');
  }
  function daily(){
    if(selectedView==='daily')window.AllMarketDaily?.mount($('allDailyMount'));
  }
  async function replication(isLong=false){
    const key=isLong?'long':'repeat';
    const res=await pagesFetch(isLong?'/api/all/long-replication':'/api/all/replication',{cache:'no-store'});
    if(!res.ok)return;
    const rr=await res.json();
    const same=rr.choices.find(s=>s.id===rr.primary.id&&s.exit===rr.primary.exit);
    if(!same)return;
    $(key+'Panel').hidden=false;
    $(key+'Range').textContent=rr.start+' 至 '+rr.end+' · '+rr.dates.length+' 个交易日 · 沿用开发期选定的规则，期间连续持仓';
    $(key+'Results').innerHTML=table(['策略','扣费后胜率','组合净收益','最大回撤','盈利 / 已结束','联合门槛'],[same,...rr.choices.filter(s=>s!==same),rr.base].map(r=>'<tr><td>'+esc(r.name)+(r===same?'<small>事先选定的主策略</small>':'')+'</td><td>'+pct(r.win)+'</td><td>'+pct(r.net,true)+'</td><td>'+pct(r.drawdown)+'</td><td>'+num(r.wins)+' / '+num(r.count)+'</td><td>'+verdict(r,rr.base)+'</td></tr>'));
    if(isLong){
      longReport=rr;summarizeAcrossPeriods();
      $('longYears').innerHTML=table(['年份','主策略胜率','组合净收益','年内最大回撤','盈利 / 已结束'],same.annual.map(y=>'<tr><td>'+y.year+'</td><td>'+pct(y.count?y.wins/y.count:null)+'</td><td>'+pct(y.net,true)+'</td><td>'+pct(y.drawdown)+'</td><td>'+num(y.wins)+' / '+num(y.count)+'</td></tr>'));
      $('longNote').textContent='该区间位于开发期之前，包含 2015 年行情剧烈波动阶段。各年度胜率按平仓年份归属，跨年持仓连续估值。';
      const quality=rr.coverage?.coverageMeta;
      if(quality?.stStart && !quality.stHistory && !quality.legacyStCoverage)$('longNote').textContent+=' 逐日 ST 状态从 '+quality.stStart+' 开始提供，更早的涨跌停按板块默认值估算。';
      if(rr.periodCoverage)$('longNote').textContent+=' 五年内共有 '+num(rr.periodCoverage.symbols)+' 只有有效日线。';
      const tail=rr.choices.find(r=>r.id==='tail');
      if(tail)$('longNote').textContent+=' 截面超跌翻红平均盈利笔 '+pct(tail.avgWin,true)+'，平均亏损笔 '+pct(-tail.avgLoss)+'。';
    }else{
      $('repeatNote').textContent='主策略分年收益与年内回撤：'+same.annual.map(y=>y.year+' 年 '+pct(y.net,true)+' / '+pct(y.drawdown)).join('，')+'。该区间与五年复测重叠，起始日单独从现金建仓。';
    }
  }
  async function budgets(){
    const res=await pagesFetch('/api/all/budget-check',{cache:'no-store'});
    if(!res.ok)return;
    const d=await res.json();
    const periods=['modern','early'].filter(k=>d.periods?.[k]);
    if(!periods.length)return;
    const rows=(k,group)=>d.periods[k][group].map(r=>'<tr><td>'+d.periods[k].start.slice(0,4)+'–'+d.periods[k].end.slice(0,4)+'</td><td>'+num(r.initial/10000)+' 万元</td><td>'+(r.count?pct(r.win):'无成交')+'</td><td>'+pct(r.net,true)+'</td><td>'+pct(r.drawdown)+'</td><td>'+num(r.wins)+' / '+num(r.count)+'</td><td>'+num(r.closedSignalDays)+'</td><td>'+pct(r.meanExposure)+'</td></tr>');
    const columns=['时期','初始本金','扣费后胜率','累计净收益','最大回撤','盈利 / 已平仓','已平仓信号日','平均仓位'];
    $('budgetResults').innerHTML=table(columns,periods.flatMap(k=>rows(k,'rows')));
    $('budgetEqual').innerHTML=table(columns,periods.flatMap(k=>rows(k,'equalWeight')));
    const annual=periods.flatMap(k=>d.periods[k].rows.find(r=>r.initial===100000).annual);
    $('budgetYears').innerHTML=table(['年份','扣费后胜率','净收益','年内最大回撤','盈利 / 已平仓','平均仓位'],annual.map(y=>'<tr><td>'+y.year+'</td><td>'+pct(y.win)+'</td><td>'+pct(y.net,true)+'</td><td>'+pct(y.drawdown)+'</td><td>'+num(y.wins)+' / '+num(y.count)+'</td><td>'+pct(y.meanExposure)+'</td></tr>'));
    $('budgetNote').textContent='开平仓按整手、单边最低佣金 5 元和至少穿过限价两档测算。五年期是见过原结果后的资金情景复算；近四年曾用于旧 100 股实验，本次在读取扩池结果前固定名额与排序。';
    const recent=d.periods.modern?.rows;
    if(recent?.length && recent.every(r=>r.win>.60 && r.net<0)){
      $('budgetNote').textContent='近四年两档本金的已平仓胜率均超过 60%，累计净收益均为负。'+$('budgetNote').textContent;
    }
    $('budgetLinks').innerHTML=periods.map(k=>'<a href="api/all/budget-'+k+'-100k-trades.csv" download>下载 '+d.periods[k].start.slice(0,4)+'–'+d.periods[k].end.slice(0,4)+' 年 10 万元逐笔成交（CSV）</a>').join(' · ')+' · <a href="api/all/budget-check.json" download>下载资金分配完整报告</a>';
    $('budgetPanel').hidden=false;
  }
  async function lots(){
    const res=await pagesFetch('/api/all/lot-sensitivity',{cache:'no-store'});
    if(!res.ok)return;
    const d=await res.json();
    if(!d.rows?.length)return;
    $('lotsPanel').hidden=false;
    $('lotsRange').textContent=d.start+' 至 '+d.end+' · 原始报价须越过卖出限价至少两档 · 各策略持仓连续估值';
    const rows=[['可分割份额参照',d.strictFractional],...d.rows.map(r=>[num(r.initial/10000)+' 万元整手账户',r])];
    $('lotsResults').innerHTML=table(['资金口径','扣费后胜率','五年净收益','最大回撤','盈利 / 已平仓','分配不足一手','平均仓位'],rows.map(([label,r])=>'<tr><td>'+label+'</td><td>'+(r.count?pct(r.win):'无成交')+'</td><td>'+pct(r.net,true)+'</td><td>'+pct(r.drawdown)+'</td><td>'+num(r.wins)+' / '+num(r.count)+'</td><td>'+num(r.underLot)+'</td><td>'+pct(r.meanExposure)+'</td></tr>'));
    $('lotsNote').textContent='收盘命中股票均分次日预算。整手账户以 100 股为单位买入，每笔单边佣金万三、最低 5 元，另计单边 0.125% 费用及滑点。分配不到一手的资金继续留在现金。可分割份额参照沿用比例费用。';
  }
  async function modern(){
    const res=await pagesFetch('/api/all/modern-report',{cache:'no-store'});
    if(!res.ok)return;
    const d=await res.json(),r=d.result;
    if(!r || !d.alternatives)return;
    $('modernPanel').hidden=false;
    window.allReportEnd=d.end;
    if(selectedView==='overview')$('asof').textContent=d.end;
    $('modernRange').textContent=d.start+' 至 '+d.end+' · '+num(d.dates.length)+' 个交易日 · 区间内共有 '+num(d.coverage.symbols)+' 只有行情，单日可用 '+num(d.coverage.min)+'–'+num(d.coverage.max)+' 只';
    let dateStats={};
    try{
      const response=await pagesFetch('/api/all/sessions');
      if(response.ok)dateStats=(await response.json()).signalDateStats || {};
    }catch{}
    const dateWin=s=>{
      const stats=dateStats[s===r?'risk':s.id];
      return stats?pct(stats.rate/100)+'<small>'+num(stats.hitDays)+' / '+num(stats.settledDays)+' 日</small>':'—';
    };
    $('modernResults').innerHTML=table(['策略','盈利股票 / 已平仓胜率','日期命中率','组合净收益','最大回撤','盈利 / 已结束','平均仓位'],[r,...d.alternatives,d.base].map(s=>'<tr><td>'+esc(s.name)+'</td><td>'+pct(s.win)+'</td><td>'+dateWin(s)+'</td><td>'+pct(s.net,true)+'</td><td>'+pct(s.drawdown)+'</td><td>'+num(s.wins)+' / '+num(s.count)+'</td><td>'+pct(s.meanExposure)+'</td></tr>'));

    $('modernNote').textContent=d.interpretation+' 获选策略'+(d.pass?'通过':'未通过')+'同一联合门槛。日期命中率为整批结算后平均扣费收益为正的信号日占比。同期沪深 300 收益 '+pct(d.benchmark.net,true)+'、最大回撤 '+pct(d.benchmark.drawdown)+'。';
    const census=d.source?.coverageMeta?.years?.[d.end.slice(0,4)];
    if(census){
      const exchanges=census.yearEndQuoted;
      $('modernNote').textContent+=' 末日有效报价：沪市 '+num(exchanges.SH)+' 只、深市 '+num(exchanges.SZ)+' 只、北交所 '+num(exchanges.BJ)+' 只。';
    }
    $('modernYears').innerHTML=table(['年份','获选策略胜率','净收益','年内最大回撤','信号日'],r.annual.map(y=>'<tr><td>'+y.year+'</td><td>'+pct(y.count?y.wins/y.count:null)+'</td><td>'+pct(y.net,true)+'</td><td>'+pct(y.drawdown)+'</td><td>'+num(y.signalDays)+'</td></tr>'));
  }
  async function load(){
    try{
      const response=await pagesFetch('/api/all/report',{cache:'no-store'});
      if(!response.ok)throw Error('HTTP '+response.status);
      report=await response.json();summary();render();summarizeAcrossPeriods();
    }catch(e){$('primaryNote').textContent='独立实测报告暂未载入（'+e.message+'）';}
  }
  $('allMethod').onclick=method;$('toLiveAll').onclick=()=>{location.hash='daily';};
  $('holdTab').onclick=()=>{phase='holdout';render();};$('devTab').onclick=()=>{phase='development';render();};
  $('equityTab').onclick=()=>{drawdown=false;plot();};$('riskTab').onclick=()=>{drawdown=true;plot();};
  window.addEventListener('research-view',()=>{daily();plot();});
  new ResizeObserver(plot).observe($('allPlot'));
  let overviewStarted=false;
  function loadOverview() {
    if (overviewStarted || selectedView!=='overview') return;
    overviewStarted=true;
    load();replication().catch(()=>{});replication(true).catch(()=>{});modern().catch(()=>{});lots().catch(()=>{});budgets().catch(()=>{});
  }
  window.addEventListener('research-view',loadOverview);daily();loadOverview();
})();
