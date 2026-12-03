'use strict';
(()=>{
  const $=id=>document.getElementById(id),fmt=(x,n=0)=>Number.isFinite(x)?x.toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
  const pct=x=>Number.isFinite(x)?fmt(x,2)+'%':'—',esc=escapeHtml;
  let report,task;
  function options(id,rows){$(id).replaceChildren(...rows.map(([v,t])=>new Option(t,v)));}
  function grid(rows,budget=false){
    const cols=budget?['本金 / 分配','已平仓','胜率','扣费收益','最大回撤']:['策略','盈利 / 已平仓','出手胜率','盈亏比','扣费收益','最大回撤','命中日 / 已结日','日期命中率'];
    return '<div class="cycle-period"><div class="table-wrap"><table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(r=>{const fields=budget?[fmt(r.initial)+' 元 · '+(r.quota?'固定名额':'等额分配'),fmt(r.closed),pct(r.winRate),pct(r.netReturn),pct(r.maxDrawdown)]:
      [esc(r.name),fmt(r.wins)+' / '+fmt(r.closed),pct(r.winRate),Number.isFinite(r.payoff)?fmt(r.payoff,2)+' 倍':'—',pct(r.netReturn),pct(r.maxDrawdown),
        fmt(r.hitDays)+' / '+fmt(r.settledDays),pct(r.dateHitRate)];
      return '<tr><th scope="row">'+fields[0]+'</th>'+fields.slice(1).map((v,i)=>'<td data-col="'+cols[i+1]+'">'+v+'</td>').join('')+'</tr>';}).join('')+'</tbody></table></div></div>';
  }
  function draw(){
    const id=$('winGroup').value,group=report.catalog.find(g=>g.id===id),budget=id==='budget',p=$('winPeriod').value;
    $('winPeriod').disabled=budget;
    $('winRows').innerHTML=budget?(report.budget?'<h3>'+esc(report.budget.start)+' 至 '+esc(report.budget.end)+'</h3>'+grid(report.budget.rows,true):'<p class="iex-empty">窗口内没有完整的小资金独立账户结果。</p>'):
      report.periods.filter(s=>!p || p===s.id).map(s=>'<section><h3>'+esc(s.label)+' · '+esc(s.start||s.from)+' 至 '+esc(s.end||s.to)+'</h3>'+
      (s.sessions?'<p class="caption">'+fmt(s.sessions)+' 个交易日，期初空仓重置资金。</p>'+grid(s.rows.filter(r=>r.group===id)):
        '<p class="iex-empty">'+esc(report.gap)+'</p>')+'</section>').join('');
    $('winMethod').innerHTML='<p>'+esc(report.note)+'</p><p>'+esc(report.universe)+'</p>'+(group?'<p>'+esc(group.note)+'</p><ul>'+
      group.rules.map(r=>'<li><b>'+esc(r.name)+'</b>　'+esc(r.rule||'')+'</li>').join('')+'</ul>':'<p>原小资金规则按各本金分别重置账户。窗口内完整区间才展示。</p>')+
      '<p><a href="'+esc(report.sourceUrl)+'" target="_blank" rel="noopener noreferrer">核对历史全市场行情</a></p>';
    $('winLinks').innerHTML=budget?(report.budget?'<a href="api/all/budget-modern-100k-trades.csv" download>下载 10 万元固定名额成交 CSV</a>':''):
      '<a href="api/all/window-'+id+'-trades.csv" download>下载该系列模拟成交 CSV</a><a href="api/all/window-'+id+'-equity.csv" download>下载该系列每日净值 CSV</a>';
  }
  function requestedGroup(){
    const groups={'#payoff':'main-payoff','#weak-study':'weak','#tape-study':'tape'};
    const requested=groups[location.hash]||new URL(location.href).searchParams.get('windowGroup');
    return [...$('winGroup').options].some(o=>o.value===requested)?requested:'main-payoff';
  }
  async function present(){
    const main=$('winGroup').value==='main-payoff';
    $('payoff').hidden=!main;$('winOther').hidden=main;$('winPeriodLabel').hidden=main;
    $('winTitle').textContent=main?'盈亏比与组合收益':'滚动五年 · 全市场冻结策略复测';
    if(main){
      window.RollingPayoff.show();
      return;
    }
    $('winSummary').textContent='正在读取近五年报告…';
    try{
      if(!report){
        if(!task)task=pagesFetch('/api/all/window-report',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json();}).finally(()=>{task=null;});
        report=await task;
        const wanted=$('winGroup').value;
        options('winGroup',[['main-payoff','沪深主板 · 盈亏比与组合收益'],...report.catalog.map(g=>[g.id,g.id==='payoff'?'全 A · 盈亏比原股票池':'全 A · '+g.name]),['budget','小资金整手模拟']]);
        $('winGroup').value=wanted;
        options('winPeriod',[['','全部区间'],...report.periods.map(p=>[p.id,p.label+' · '+p.from+' 至 '+p.to])]);
      }
      if(selectedView!=='overview'||$('winGroup').value==='main-payoff')return;
      draw();
      const tested=report.periods.filter(p=>p.sessions), rules=report.catalog.flatMap(g=>g.rules.map(r=>[g.id,r.id]));
      const meets=r=>r && r.winRate>60 && r.payoff>=1.5 && r.netReturn>0;
      const passed=rules.filter(([group,id])=>tested.length && tested.every(p=>meets(p.rows.find(r=>r.group===group && r.id===id))));
      $('winVerdict').textContent='可核验的 '+tested.length+' 段中，'+passed.length+' / '+rules.length+' 种规则逐段同时满足出手胜率 >60%、盈亏比 ≥1.5 倍、扣费收益为正。';
      $('asof').textContent=report.asOf;$('winSummary').textContent=report.start+' 至 '+report.asOf+'。窗口随最新收盘日期滚动。';
      $('winCoverage').textContent='全 A 完整复测行情截至 '+report.archiveEnd+'。各段重置现金和持仓，完整原股票池缺行情的区间保留为空。';
    }catch(e){if(!$('winOther').hidden)$('winSummary').textContent='五年复测报告暂不可读（'+e.message+'）。';}
  }
  function enter(){
    if(selectedView==='daily')window.AllMarketDaily?.mount($('allDailyMount'));
    if(selectedView!=='overview')return;
    $('winGroup').value=requestedGroup();
    present();
  }
  $('winGroup').onchange=()=>{
    const u=new URL(location.href),g=$('winGroup').value;
    if(g==='main-payoff')u.searchParams.delete('windowGroup');else u.searchParams.set('windowGroup',g);
    u.hash=g==='main-payoff'?'payoff':'overview';
    history.replaceState(history.state,'',u);
    present();
  };
  $('winPeriod').onchange=draw;addEventListener('research-view',enter);enter();
})();
