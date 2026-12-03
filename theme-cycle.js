'use strict';
(() => {
  const el = id => document.getElementById(id);
  const root = el('cycleView');
  const visible = () => !root.hidden && !el('indexStrategy').hidden;
  const esc = s => escapeHtml(String(s ?? '—'));
  const format = (x,n = 0) => Number.isFinite(x) ? x.toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}) : '—';
  const percent = (x,signed = false) => Number.isFinite(x) ? (signed && x > 0 ? '+' : '') + format(x,2) + '%' : '—';
  const multiple = x => Number.isFinite(x) ? format(x,2) + ' 倍' : '—';
  const count = x => Number.isInteger(x) ? format(x) : '—';
  const note = s => '<p class="ix-note">'+esc(s)+'</p>';
  const empty = s => '<p class="iex-empty">'+esc(s)+'</p>';
  const sourceLink = (url,label) => /^https?:\/\//.test(url || '')
    ? '<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>' : '';
  let report = null, reportRequest = null, generation = 0, day = null, selected = '';
  const optionList = (node,pairs) => node.replaceChildren(...pairs.map(([id,name])=>new Option(name,id)));
  const names = () => Object.fromEntries(report.strategies.map(s=>[s.id,s.name]));
  async function read(url) {
    const reply = await pagesFetch(url,{cache:'no-cache'});
    if (!reply.ok) throw Error('HTTP '+reply.status);
    return reply.json();
  }
  function holdout() {
    return report.periods.find(p=>p.id === 'holdout') || report.periods.at(-1);
  }
  function showReport() {
    const last = holdout();
    const results = Object.values(last?.stats || {});
    const winners = report.strategies.filter(s=>last?.stats[s.id]?.pass);
    const limited = results.filter(h=>h.sampleFlag).length;
    el('cycleFinding').innerHTML = !last ? '最近五年内已无这项冻结研究的历史留出日。' : '<strong>最后 '+count(last.sessions)+' 个交易日留出检验</strong>　'+
      winners.length+' / '+results.length+' 种策略同时达到出手胜率 &gt;60%、盈亏比 ≥1.50 倍、扣费收益为正。'+
      (winners.length ? '达标策略为'+winners.map(s=>esc(s.name)).join('、')+'。' : '')+
      (limited ? '留出段有 '+limited+' 种策略已平仓不足 30 笔。' : '');
    el('cycleValidation').textContent = report.validationNote || '';
    const options = [['','全部策略'],...report.strategies.map(s=>[s.id,s.name])];
    optionList(el('cycleStrategy'),options);
    optionList(el('cycleDailyStrategy'),options);
    const intervals=report.periods.map(p=>[p.id,p.label+' · '+count(p.sessions)+' 日']);
    if (report.forward) intervals.push(['forward','冻结后独立模拟']);
    optionList(el('cyclePeriod'),[['','全部区间'],...intervals]);
    el('cycleDate').min = report.dates[0];
    el('cycleDate').max = report.dates.at(-1);
    const rules = report.strategies.map(s=>'<li><b>'+esc(s.name)+'</b>　'+esc(s.rule)+'</li>').join('');
    const sources=(report.sources || []).map(s=>sourceLink(s.url,s.name)).filter(Boolean);
    const coverage=report.coverage || {};
    const fields=[['主板题材归档','themeDays',' 天'],['完整涨停与炸板双池','poolDays',' 天'],
      ['收盘涨停','sealedEvents',' 只次'],['收盘炸板','brokenEvents',' 只次'],
      ['有报价的主板股票','quotedCodes',' 只'],['成交行情','tradedRows',' 行'],
      ['模拟信号','signals',' 笔'],['含报价缺口的信号','priceGaps',' 笔']];
    const coverageText=fields.filter(([,key])=>Number.isFinite(coverage[key]))
      .map(([label,key,unit])=>label+' '+count(coverage[key])+unit).join('，');
    el('cycleMethod').innerHTML = '<ul>'+rules+'</ul>'+(report.method || []).map(note).join('')+
      (typeof report.sourceNote==='string' ? note(report.sourceNote) : '')+
      (typeof report.priceNote==='string' ? note(report.priceNote) : '')+
      (coverageText ? note(coverageText+'。') : '')+
      (sources.length ? '<p>'+sources.join(' · ')+'</p>' : '')+
      (report.rulesSha256 ? '<p class="cycle-diagnostics">冻结规则 SHA-256　<code>'+esc(report.rulesSha256)+'</code></p>' : '');
    drawResults();
  }
  function outcome(s,h,forward) {
    const cells = [
      ['已平仓 / 信号',count(h.closed)+' / '+count(h.signals),count(h.wins)+' 笔盈利'],
      ['出手胜率',percent(h.winRate)],
      ['盈亏比',multiple(h.payoff)],
      ['扣费收益',percent(h.netReturn,true)],
      ['最大回撤',percent(h.maxDrawdown)],
      ['日期命中率',percent(h.dateHitRate),count(h.hitDays)+' 命中 / '+count(h.settledDays)+' 已结日']
    ];
    const flag = h.closed===0 ? '零笔平仓' : h.sampleFlag ? '小样本' : '';
    const verdict = forward ? (flag || '已归档样本') : h.pass && h.sampleFlag ? '达标但样本少' : (h.pass ? '达标' : '未达标')+(flag ? ' · '+flag : '');
    return '<tr><th scope="row">'+esc(s.name)+'<small>'+verdict+'</small></th>'+cells.map(([label,value,detail])=>
        '<td data-col="'+label+'">'+value+(detail ? '<small>'+detail+'</small>' : '')+'</td>').join('')+'</tr>';
  }
  function drawResults() {
    const target = el('cyclePeriod').value, rule = el('cycleStrategy').value, last = holdout();
    const order = last ? [last,...report.periods.filter(p=>p!==last)] : [];
    if (report.forward) order.push({...report.forward,id:'forward',label:'冻结后独立模拟',sessions:report.forward.days});
    el('cycleRows').innerHTML = order.filter(p=>!target || target===p.id).map(p=>{
      const forward=p.id==='forward';
      const body = report.strategies.filter(s=>(!rule || s.id===rule) && p.stats[s.id]).map(s=>outcome(s,p.stats[s.id],forward)).join('');
      const title = (p===last ? '末段留出 · ' : '') + p.label;
      const header='<section class="cycle-period '+(p===last?'holdout':'')+'"><h3>'+esc(title)+'</h3><small>'+
        esc(p.start)+' 至 '+esc(p.end)+' · '+count(p.sessions)+(forward?' 个及时归档交易日':' 个交易日')+'</small>';
      const gap=forward && p.missingDays?.length ? note('有 '+p.missingDays.length+' 个交易日缺少及时归档。逾期补看的信号单独保留。') : '';
      if (forward && !p.sessions) return header+gap+empty('尚无及时归档的前向记录，等待收盘观察。')+'</section>';
      return header+gap+'<div class="table-wrap"><table aria-label="'+esc(title)+
        '"><thead><tr>'+['策略','已平仓 / 信号','出手胜率','盈亏比','扣费收益','最大回撤','日期命中率'].map(s=>'<th scope="col">'+s+'</th>').join('')+
        '</tr></thead><tbody>'+body+'</tbody></table></div></section>';
    }).join('');
  }
  function marketView(record) {
    const {market,sentiment,cycle,priorSentiment} = record;
    const delta = Number.isFinite(cycle?.delta) ? (cycle.delta>0?'+':'')+format(cycle.delta,1)+' 分' : '—';
    const ms = record.marketBreak;
    const metrics = [
      ['当日情绪分',format(sentiment?.score,1),'昨日 '+format(priorSentiment?.score,1)+' · 变化 '+delta],
      ['沪深 300',percent(market?.change,true),market?.regime || '指数行情待核'],
      ['上涨家数占比',percent(sentiment?.breadth)],
      ['封板率',percent(sentiment?.sealRate)],
      ['昨日涨停晋级率',percent(sentiment?.promotionRate)],
      ['主板收盘炸板率',poolBreakText(ms,'—'),ms ? '炸板 /（收盘涨停＋炸板）' : '缺少完整分母']
    ];
    el('cycleMarket').innerHTML='<div class="cycle-phase"><b>'+esc(cycle?.phase || '待核')+'</b><span>今日情绪阶段 · 昨日'+esc(cycle?.previousPhase || '待核')+
      '</span></div><dl class="cycle-numbers">'+metrics.map(([label,value,detail])=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd>'+
        (detail ? '<small>'+esc(detail)+'</small>' : '')+'</div>').join('')+'</dl>';
  }
  function nodeCards(nodes) {
    if (!nodes) return empty('缺少上一交易日的高标记录。');
    const labels = {broken:'断板',continued:'继续连板',unverified:'待核实'};
    const heading = '<p class="cycle-diagnostics">'+esc(nodes.previousDate || '前日待核')+' · 前日最高 '+count(nodes.previousHeight)+
      ' 板 · '+esc(nodes.kind || '状态待核')+'</p>';
    if (!nodes.leaders?.length) return heading+empty('该日没有可核验的前日高标。');
    return heading+'<div class="cycle-node-list">'+nodes.leaders.map(s=>
      '<article class="cycle-node"><h4>'+esc(s.name)+' '+esc(s.code)+'</h4><p>昨日 '+count(s.level)+' 板 · '+esc(labels[s.status] || s.status)+'</p>'+
      '<p class="cycle-seals">昨日首次封板 '+sealClock(s.previousFirst)+' · 最后封板 '+sealClock(s.previousLast)+
        ' · 开板 '+(Number.isInteger(s.previousOpenCount)?count(s.previousOpenCount)+' 次':'—')+'</p>'+
      '<p>'+ (s.status==='broken' ? '释放题材　':'原有题材　')+esc(s.themes?.length ? s.themes.join('、') : '暂无可核实归属')+'</p>'+
      (Number.isFinite(s.rawClose) && Number.isFinite(s.rawUpper) ? '<p>当日收盘 '+format(s.rawClose,2)+' 元 · 涨停价 '+format(s.rawUpper,2)+' 元</p>' : '')+
      (s.reason ? '<small>'+esc(s.reason)+'</small>' : '')+'</article>').join('')+'</div>';
  }
  function showNodes() {
    el('cycleBreaks').innerHTML=nodeCards(day.nodes)+(day.priorNodes ? '<details class="ix-stages"><summary>查看上一交易日的断板记录</summary>'+
      nodeCards(day.priorNodes)+'</details>' : '');
  }
  function pickCard(c,ruleNames) {
    const leaders=(c.leaders || []).map(s=>s.name+' '+s.code+'（'+count(s.level)+' 板）').join('、');
    return '<article class="cycle-pick"><h4>'+esc(c.name)+' '+esc(c.code)+' <span>'+esc(ruleNames[c.strategy])+' · 第 '+count(c.rank)+' 名</span></h4>'+
      '<p>低位 '+count(c.level)+' 板 · '+esc(c.theme)+(c.secondaryTheme ? ' / '+esc(c.secondaryTheme) : '')+'</p>'+
      '<p>对应高标　'+esc(leaders || '未核实')+(c.nodeDate ? ' · '+esc(c.nodeDate) : '')+'</p>'+
      '<p class="cycle-seals">首次封板 '+sealClock(c.first)+' · 最后封板 '+sealClock(c.last)+' · 开板 '+
        (Number.isInteger(c.openCount)?count(c.openCount)+' 次':'—')+'</p>'+
      '<p>当日题材炸板率 '+poolBreakText(c.themeBreak,'缺少完整分母')+'。昨日同题材涨停股的今日炸板率 '+poolBreakText(c.priorThemeBreak,'—')+'。</p>'+
      '<p>入选依据　'+esc(c.reason || '待核')+'</p>'+researchCandles.markup(c.code,c.name,day.date)+'</article>';
  }
  function drawCandidates() {
    if (!day) return;
    const sid=el('cycleDailyStrategy').value, ruleNames=names();
    const picks=day.candidates.filter(c=>!sid || c.strategy===sid);
    const active=Object.entries(day.active || {}).filter(([id,enabled])=>enabled && (!sid || sid===id)).map(([id])=>ruleNames[id]);
    el('cycleCount').textContent='收盘筛出 '+picks.length+' 笔信号、'+new Set(picks.map(c=>c.code)).size+
      ' 只股票。候选由当日规则推断，后续能否接力仍待观察。'+ (active.length ? '盘面满足 '+active.join('、')+' 的环境条件。' : '');
    const diagnostics=report.strategies.filter(s=>(!sid || s.id===sid) && day.diagnostics?.[s.id]).map(s=>
      '<li><b>'+esc(s.name)+'</b>　'+esc(day.diagnostics[s.id])+'</li>');
    const explanation=diagnostics.length ? (sid ? note(day.diagnostics[sid]) :
      '<details class="ix-stages"><summary>各策略当日触发或空仓原因</summary><ul>'+diagnostics.join('')+'</ul></details>') : '';
    el('cycleCandidates').innerHTML=(picks.length ? '<div class="cycle-picks">'+picks.map(c=>pickCard(c,ruleNames)).join('')+'</div>' :
      empty(day.status==='missing' ? '该日资料缺失，无法核验补涨候选。' : '当日没有符合'+(sid ? '该策略' : '冻结规则')+'的补涨候选。'))+explanation;
    const dates=report.signalDates && (sid ? report.signalDates[sid] || [] : Object.values(report.signalDates).flat());
    const latest=Array.isArray(dates) && dates.filter(d=>d<=report.asOf).sort().at(-1);
    el('cycleLastSignal').hidden=!latest || latest===selected;
    el('cycleLastSignal').onclick=latest ? ()=>chooseDate(latest,true) : null;
  }
  async function chooseDate(value,updateUrl) {
    const token=++generation;
    selected=value || ''; day=null;
    el('cycleDate').value=selected;el('asof').textContent=selected || '待选择';
    el('cyclePrev').disabled=!report.dates.some(d=>d<selected);
    el('cycleNext').disabled=!report.dates.some(d=>d>selected);
    el('cycleLatest').disabled=selected===report.asOf;
    el('cycleDay').hidden=true;el('cycleDayRetry').hidden=true;
    if (updateUrl) {
      const u=new URL(location.href);
      u.searchParams.set('researchTab','cycle');
      if (selected) u.searchParams.set('cycleDate',selected);else u.searchParams.delete('cycleDate');
      u.searchParams.delete('nodeDragonDate');
      history.replaceState(history.state,'',u);
    }
    dispatchEvent(new CustomEvent('cycle-date-picked',{detail:{date:selected,follow:updateUrl}}));
    if (!report.dates.includes(selected)) { el('cycleDayStatus').textContent='该日期没有已公布的周期研究档案，可选择相邻交易日。'; return; }
    el('cycleDayStatus').textContent='读取 '+selected+' 收盘行情…';
    try {
      const result=await read('/api/index-strategy/cycle-days/'+selected+'.json');
      if (token!==generation || !visible()) return;
      if (result.date!==selected || !Array.isArray(result.candidates)) throw Error('归档日期或候选名单不完整');
      day=result;marketView(day);showNodes();drawCandidates();
      const status={ready:'',partial:'部分记录待核。',missing:'缺少当日核验资料。'}[day.status] || '';
      const scope={historical:'历史收盘回放。',forward:'冻结后逐日归档。',retrospective:'逾期补看，当日未及时归档，不计入前向成绩。'};
      el('cycleDayStatus').textContent=(scope[day.observationStatus] || '')+status+(day.quality || []).join('　');
      el('cycleDay').hidden=false;
    } catch(error) {
      if (token!==generation || !visible()) return;
      el('cycleDayStatus').textContent='该日档案暂时不可读（'+error.message+'）。';
      el('cycleDayRetry').hidden=false;
    }
  }
  async function load() {
    if (!visible()) return;
    const token=++generation;
    el('cycleRetry').hidden=true;
    if (!report) {
      el('cycleLoading').textContent='正在读取情绪周期研究…';
      el('cycleLoading').hidden=false;
      try {
        if (!reportRequest) reportRequest=read('/api/index-strategy/theme-cycle.json').finally(()=>{reportRequest=null;});
        const next=await reportRequest;
        if (token!==generation || !visible()) return;
        if (!next.dates?.length || !Array.isArray(next.periods) || !next.strategies?.length) throw Error('报告缺少交易日或检验区间');
        report=next;showReport();
      } catch(error) {
        if (token!==generation || !visible()) return;
        report=null;el('cycleLoading').textContent='周期报告暂时不可读（'+error.message+'）。';el('cycleRetry').hidden=false;return;
      }
    }
    el('cycleLoading').hidden=true;el('cycleContent').hidden=false;
    const q=new URL(location.href).searchParams;
    chooseDate(q.get('cycleDate') || (q.get('researchTab')==='cycle' ? q.get('date') : null) || report.asOf,false);
  }
  el('cycleDate').onchange=()=>chooseDate(el('cycleDate').value,true);
  el('cyclePrev').onclick=()=>chooseDate(report.dates.findLast(d=>d<selected),true);
  el('cycleNext').onclick=()=>chooseDate(report.dates.find(d=>d>selected),true);
  el('cycleLatest').onclick=()=>chooseDate(report.asOf,true);
  el('cycleDayRetry').onclick=()=>chooseDate(selected,false);
  el('cycleRetry').onclick=load;
  el('cyclePeriod').onchange=drawResults;el('cycleStrategy').onchange=drawResults;
  el('cycleDailyStrategy').onchange=drawCandidates;
  el('cycleJump').onclick=()=>el('cycleResults').scrollIntoView({block:'start'});
  el('cycleJumpDay').onclick=()=>el('cycleHeadline').scrollIntoView({block:'start'});
  el('cycleToLadder').onclick=()=>dispatchEvent(new CustomEvent('cycle-open-ladder',{detail:{date:selected}}));
  addEventListener('cycle-enter',load);load();
})();
