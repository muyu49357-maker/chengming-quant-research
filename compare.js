/* Side by side on an immutable historical holdout; latest daily bars load separately. */
(() => {
  'use strict';
  const seriesColors = {gaprepair:'#7856d3',squeeze:'#147c85',relative:'#c77928',benchmark:'#828995'};
  let validationReport, dailyReport, fixedMarket, dailyMarket, dailyVersion, requestedStrategy;
  let showDrawdown=false, checking=false, worker;
  const fmt = (v, sign=false) => v==null ? '—' : (sign && v>0?'+':'')+(v*100).toFixed(2)+'%';
  const dot = id => '<i class="strategy-dot" style="--series:'+seriesColors[id]+'"></i>';
  async function json(path, options){
    const response=await pagesFetch(path,{cache:'no-store',...options});
    if(!response.ok)throw Error('读取失败（HTTP '+response.status+'）');
    return response.json();
  }
  function showTable(){
    const r=validationReport, d=fixedMarket;
    $('testDates').textContent=r.dates[0]+' 至 '+r.dates.at(-1)+' · '+r.dates.length+' 个交易日 · 沪深固定研究池 '+d.stockCount+' 只';
    const rows=r.strategies.map(s=>{
      const values=r.results[s.id];
      const activeDays=values.audit.signalDays;
      return '<tr><td><strong>'+dot(s.id)+escapeHtml(s.name)+'</strong><small>'+escapeHtml(s.scoreLabel)+ '</small></td><td>'+fmt(values.win)+'</td><td class="'+color(values.net)+'">'+fmt(values.net,true)+'</td><td>'+fmt(values.drawdown)+'</td><td>'+values.wins+' / '+values.count+'</td><td>'+activeDays+'</td><td>'+values.audit.opened+'</td></tr>';
    });
    const b=r.benchmark;
    rows.push('<tr class="reference"><td><strong>'+dot('benchmark')+'沪深 300</strong><small>价格指数基准</small></td><td>—</td><td class="'+color(b.net)+'">'+fmt(b.net,true)+'</td><td>'+fmt(b.drawdown)+'</td><td>—</td><td>—</td><td>—</td></tr>');
    $('comparisons').innerHTML=rows.join('');
    $('compareNote').textContent='所有收盘信号均纳入模拟，次日开盘按可用资金建仓。胜率按扣费后盈利笔数除以已结束笔数，组合收益为全区间累计值。';
    $('curveMeta').textContent='从同一日以净值 1 起算，空余资金保留为现金。';
    $('compareLegend').innerHTML=[...r.strategies,{id:'benchmark',name:'沪深 300'}].map(s=>'<span>'+dot(s.id)+escapeHtml(s.name)+'</span>').join('');
    const options=r.strategies.map(s=>'<option value="'+s.id+'">'+escapeHtml(s.name)+'</option>').join('');
    $('auditStrategy').innerHTML=options;$('yearStrategy').innerHTML=options;
    $('auditDate').innerHTML=r.dates.slice().reverse().map(d=>'<option>'+d+'</option>').join('');
    requestDay();showYears();draw();
  }
  function requestDay(){
    if(validationReport)worker.postMessage({type:'day',id:$('auditStrategy').value,date:$('auditDate').value});
  }
  function showDay({rows,id,date}){
    if(id!==$('auditStrategy').value||date!==$('auditDate').value)return;
    const s=validationReport.strategies.find(s=>s.id===id);
    const status={pending:'期末待开盘',opened:'已模拟建仓',cashBlocked:'资金不足',openBlocked:'开盘受限',noQuote:'次日无行情'};
    $('auditLine').textContent=date+' · 共 '+rows.length+' 个信号 · '+s.scoreLabel;
    $('auditRows').innerHTML=rows.map(p=>'<tr><td>'+escapeHtml(p.name)+'<small>'+escapeHtml(p.code)+'</small></td><td>'+p.score.toFixed(2)+escapeHtml(s.scoreUnit)+'</td><td>'+escapeHtml(status[p.execution]||p.execution)+'</td><td>'+escapeHtml(p.exitDate||'—')+'</td><td>'+fmt(p.signalReturn,true)+'</td></tr>').join('')||'<tr><td colspan="5" class="empty">当日无命中</td></tr>';
  }
  function showYears(){
    if(!validationReport)return;
    const r=validationReport.results[$('yearStrategy').value], a=r.audit;
    $('yearRows').innerHTML=r.years.map(y=>'<tr><td>'+y.year+'</td><td>'+fmt(y.count?y.wins/y.count:null)+'</td><td>'+fmt(y.net,true)+'</td><td>'+fmt(y.drawdown)+'</td><td>'+y.wins+' / '+y.count+'</td></tr>').join('');
    $('yearNote').textContent='全部信号 '+a.candidates+' 笔，已建仓 '+a.opened+' 笔，开盘受限 '+a.openBlocked+' 笔，缺行情 '+a.noQuote+' 笔，资金不足 '+a.cashBlocked+' 笔，期末待开盘 '+a.pending+' 笔。另按每个可成交信号单独跟踪，已结束 '+r.signalStats.completed+' 笔，扣费后胜率 '+fmt(r.signalStats.win)+'。';
  }
  function draw(){
    const holder=$('comparePlot');
    if(!validationReport||!holder.clientWidth)return;
    const r=validationReport;
    const sets=[...r.strategies.map(s=>({id:s.id,name:s.name,curve:r.results[s.id].curve})),{id:'benchmark',name:'沪深 300',curve:r.benchmark.curve}].map(s=>{
      let peak=1;
      return {...s,points:s.curve.map(p=>{
        if(p.equity==null)return null;
        peak=Math.max(peak,p.equity);
        return showDrawdown?p.equity/peak-1:p.equity;
      })};
    });
    const values=sets.flatMap(s=>s.points.filter(Number.isFinite));
    if(!values.length)return;
    const w=holder.clientWidth,h=holder.clientHeight, left=48, right=w-10,top=12,bottom=h-27;
    const min=Math.min(...values),max=Math.max(...values),pad=Math.max(.003,(max-min)*.06);
    const lo=min-pad,hi=showDrawdown?0:max+pad;
    const dates=r.dates, n=dates.length;
    const x=i=>left+(right-left)*i/Math.max(1,n-1), y=v=>top+(hi-v)*(bottom-top)/(hi-lo);
    const format=v=>showDrawdown?(v*100).toFixed(1)+'%':v.toFixed(3);
    let parts='';
    for(let j=0;j<=4;j++){
      const v=lo+(hi-lo)*j/4;
      parts+='<line x1="'+left+'" x2="'+right+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#e4e4ed" stroke-dasharray="4 4"/><text x="'+(left-6)+'" y="'+(y(v)+4)+'" text-anchor="end">'+format(v)+'</text>';
    }
    const ticks=w<440?3:5;
    for(let j=0;j<ticks;j++){
      const i=Math.round(j*(n-1)/(ticks-1));
      parts+='<text x="'+x(i)+'" y="'+(h-5)+'" text-anchor="'+(j===0?'start':j===ticks-1?'end':'middle')+'">'+dates[i].slice(0,7)+'</text>';
    }
    for(const s of [...sets].reverse()){
      let pen=false;
      const path=s.points.map((v,i)=>{if(v==null){pen=false;return '';}const cmd=pen?'L':'M';pen=true;return cmd+x(i).toFixed(1)+' '+y(v).toFixed(1);}).join(' ');
      parts+='<path d="'+path+'" fill="none" stroke="'+seriesColors[s.id]+'" stroke-width="'+(s.id==='benchmark'?'1.8':'2.3')+'" '+(s.id==='benchmark'?'stroke-dasharray="5 4"':'')+'/>';
    }
    holder.innerHTML='<svg role="img" aria-label="三种策略与沪深300的'+(showDrawdown?'回撤':'净值')+'对比" viewBox="0 0 '+w+' '+h+'">'+parts+'</svg><div class="tooltip" hidden></div>';
    const tip=holder.querySelector('.tooltip');
    holder.onpointermove=e=>{
      const offset=e.clientX-holder.getBoundingClientRect().left;
      const i=Math.round(Math.min(1,Math.max(0,(offset-left)/(right-left)))*(n-1));
      tip.innerText=[dates[i],...sets.map(s=>s.name+' '+(s.points[i]==null?'—':format(s.points[i])))].join('\n');
      tip.hidden=false;tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,offset+8))+'px';
    };
    holder.onpointerleave=()=>{tip.hidden=true;};
    $('compareNav').classList.toggle('on',!showDrawdown);
    $('compareDD').classList.toggle('on',showDrawdown);
  }
  function renderDaily(){
    const r=dailyReport,d=dailyMarket;
    const date=r.dates.at(-1);
    window.marketAsOf=date;
    if(['largecap','largecapdaily'].includes(selectedView))$('asof').textContent=date;
    $('dailyPreviewDate').textContent=date+' · 原固定研究池中的沪深主板 '+d.stocks.length+' 只，当日有行情 '+r.coverage[date]+' 只';
    $('dailyPreview').innerHTML=r.strategies.map(s=>{
      const picks=r.daily[date][s.id];
      return '<button data-strategy="'+s.id+'"><strong>'+escapeHtml(s.name)+'</strong><b>'+picks.length+' 只命中</b><small>'+escapeHtml(picks.slice(0,2).map(p=>p.name).join('、')||'当日没有符合条件的股票')+'</small></button>';
    }).join('');
    $('dailyPreview').querySelectorAll('button').forEach(b=>b.onclick=()=>{
      requestedStrategy=b.dataset.strategy;mountDaily();location.hash='largecapdaily';
    });
    mountDaily();
  }
  function mountDaily(){
    if(!dailyReport)return;
    DailyScreen.mount($('dailyScreen'),dailyReport,{...dailyMarket.meta,stockCount:dailyMarket.stocks.length,strategyId:requestedStrategy});
    requestedStrategy=undefined;
  }
  function explain(){
    if(!fixedMarket)return;
    const d=fixedMarket;
    modal('回测口径与数据来源','<p><b>验证期</b>　'+escapeHtml(d.start)+' 至 '+escapeHtml(d.end)+'，每个账户从区间首日空仓起算，区间前行情仅用于指标预热。这是原三条冻结规则的历史复测，股票池偏重大盘股。</p><p><b>股票池</b>　采用博时沪深 300 ETF 于 2021-08-31 公开的中期报告第 7.3 节，固定持仓市值前 100 只。<a href="https://www.sse.com.cn/disclosure/fund/announcement/c/new/2021-08-31/515130_20210831_1_S2URykz9.pdf" target="_blank" rel="noopener">原始持仓披露</a></p><p><b>每日入选</b>　次日开盘模拟建仓，单日新仓最多占信号日收盘净值的 10%，受可用现金约束，在当天所有信号间均分。同股连续命中按不同批次记录。</p><p><b>收益与风险</b>　持有 10 个交易日，按收盘退出，无法卖出则顺延。双边合计成本 0.31%，未模拟整手、最低佣金与市场冲击。未平仓按最后可得收盘价估值。最大回撤按组合每日净值计算。海通证券吸收合并按换股比例结算。</p>'+validationReport.strategies.map(s=>'<p><b>'+escapeHtml(s.name)+'</b>　'+escapeHtml(s.rule)+'</p>').join('')+'<p>行情来源：'+escapeHtml(d.meta.source||'新浪财经')+'。基准为沪深 300 价格指数。上市期间共有 '+escapeHtml(d.meta.suspendedOrMissingStockDays)+' 个股日停牌或缺行情。缺行情沿用上一可得估值。</p>');
  }
  async function check(force=false){
    if(checking)return;
    checking=true;
    try {
      const st=await json('/api/daily/fresh/status');
      if(st.latestDate && (dailyReport==null || st.version!==dailyVersion)){
        const d=await json('/api/daily/fresh');
        dailyMarket={...d,stocks:d.stocks.filter(Quant.isMainBoard)};
        dailyReport=Validation.runFresh(dailyMarket);
        dailyVersion=st.version;renderDaily();
      }
      const notes={refreshing:'正在检查最新收盘行情…',ready:'已完成行情检查',idle:'等待下一次行情检查',error:'更新失败，保留最近一次成功的名单'};
      $('refreshStatus').textContent=(notes[st.state]||'收盘日线')+' · 数据截至 '+(st.latestDate||'暂无')+(st.error?' · '+st.error:'')+'。此处显示最近一次发布的行情。';
      $('refreshDaily').disabled=st.state==='refreshing';
      if(st.state==='refreshing')setTimeout(()=>check(),3500);
    }catch(error){$('refreshDaily').disabled=false;$('refreshStatus').textContent='行情服务暂不可用。'+error.message+'；当前仍可查看已载入的名单。';}
    finally{checking=false;}
  }
  $('protocol').onclick=explain;
  $('openDaily').onclick=()=>{location.hash='largecapdaily';};
  $('refreshDaily').onclick=()=>check(true);
  $('compareNav').onclick=()=>{showDrawdown=false;draw();};
  $('compareDD').onclick=()=>{showDrawdown=true;draw();};
  new ResizeObserver(draw).observe($('comparePlot'));
  $('auditDate').onchange=requestDay;$('auditStrategy').onchange=requestDay;$('yearStrategy').onchange=showYears;
  function initArchive(){
    if(worker||!['largecap','largecapdaily'].includes(selectedView))return;
  worker=new Worker('replay-worker.js');
  worker.onmessage=({data})=>{
    if(data.type==='report'){validationReport=data.report;fixedMarket=data.market;showTable();}
    else if(data.type==='day')showDay(data);
    else if(data.type==='error')$('testDates').textContent='长区间行情未能载入：'+data.message;
  };
  worker.onerror=()=>{$('testDates').textContent='回测计算未完成，请刷新后重试。';};
  worker.postMessage({type:'load'});check();
  }
  window.addEventListener('research-view',initArchive);initArchive();
  setInterval(()=>{if(['largecap','largecapdaily'].includes(selectedView))check();},60000);
})();
