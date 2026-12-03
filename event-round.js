'use strict';
(() => {
  const root = document.querySelector('[data-event-round-root]');
  if (!root) return;
  const id = name => root.querySelector('#er' + name);
  const make = (tag, value, cls) => {
    const element = document.createElement(tag);
    if (value != null) element.textContent = value;
    if (cls) element.className = cls;
    return element;
  };
  const number = (v, digits = 0) => Number.isFinite(v) ? v.toLocaleString('zh-CN', {
    minimumFractionDigits:digits, maximumFractionDigits:digits
  }) : '—';
  const pct = (v, sign = false) => Number.isFinite(v) ? (sign && v > 0 ? '+' : '') + number(v, 2) + '%' : '—';
  const payoff = v => Number.isFinite(v) ? number(v, 2) + ' 倍' : '—';
  const dayString = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const query = key => new URL(location.href).searchParams.get(key);
  const setQuery = (key, value) => {
    const url = new URL(location.href);
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
    history.replaceState(history.state, '', url);
  };
  let report, request, periods, specs, primary;
  const tableColumns = ['平仓笔数', '出手胜率', '盈亏比', '扣费组合收益', '命中日 / 已结日', '日期命中率', '最大回撤', '判定'];
  const tradeStates = {closed:'已平仓', open:'期末仍持仓', pending:'待开盘', pendingExit:'待卖出', unfilled:'未成交', unverified:'成交待核', closedUnverified:'平仓价格待核'};
  const trading = trade => tradeStates[trade?.status] || trade?.status || '成交记录待核';
  const external = (url, label) => {
    try {
      const u = new URL(url);
      if (u.protocol !== 'https:' || u.username || u.password) return null;
      const a = make('a', label);
      a.href = u.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      return a;
    } catch { return null; }
  };
  const year = p => /^\d{4}$/.test(p.id);
  const periodName = p => year(p) ? (p.id + ' 年') : p.label;
  const range = p => p.start + ' 至 ' + p.end + ' · ' + number(p.sessions) + ' 个交易日';
  const selected = s => s.id === primary;
  const kind = s => selected(s) ? '验证段正式预选' : s.kind === 'baseline' ? '上轮原基线' : '新策略对照';
  const ordered = () => [...report.strategies].sort((a,b) => Number(selected(b))-Number(selected(a)) || Number(a.kind==='baseline')-Number(b.kind==='baseline'));
  const opts = (target, pairs, value) => {
    target.replaceChildren(...pairs.map(([v, label]) => new Option(label, v)));
    if ([...target.options].some(o => o.value === value)) target.value = value;
  };
  const para = (target, text, cls = 'ix-note') => target.append(make('p', text, cls));

  root.innerHTML = `
    <section class="card cycle-section" aria-labelledby="erTitle">
      <div class="cycle-heading"><div><h2 id="erTitle">公告与当天盘面选股</h2><p id="erRange" class="ix-note"></p></div></div>
      <p id="erLoad" role="status" class="ix-status">正在读取近五年公告与逐日行情…</p>
      <button type="button" class="method-btn" id="erRetry" hidden>重新读取</button>
      <div id="erOverview" hidden>
        <p id="erSummary" class="cycle-finding" role="status"></p>
        <div id="erPrimary"></div>
        <p id="erBaseline" class="ix-note"></p>
      </div>
    </section>
    <section class="card cycle-section" id="erCompare" hidden>
      <div class="cycle-heading"><h2>连续留出与分年回测</h2></div>
      <div class="cycle-filters">
        <label>区间<select id="erPeriod"></select></label><label>策略<select id="erRule"></select></label>
        <label>达标筛选<select id="erResult"><option value="all">显示全部</option><option value="four">四项数值达标</option><option value="selected">只看正式预选</option></select></label>
      </div>
      <p id="erCompareNote" class="ix-note"></p><div id="erRows" class="cycle-period"></div>
      <h3>逐年表现</h3>
      <label>对照策略 <select id="erAnnual"></select></label><div id="erYears" class="cycle-period"></div>
      <p class="ix-note">每个自然年独立从 100 万元起算。连续留出允许跨年持仓。日期命中率按已结清的信号日计算，当天入选并成交的股票等权平均扣费收益为正，计为命中一天。</p>
    </section>
    <section class="card cycle-section" id="erDaily" hidden>
      <div class="cycle-heading"><h2>逐日模拟选股与个股 K 线</h2></div>
      <div class="ix-toolbar cycle-date"><label for="erDate">收盘日期</label><input id="erDate" type="date">
        <div class="ix-date-controls"><button type="button" id="erPrev">上一交易日</button><button type="button" id="erNext">下一交易日</button><button type="button" id="erRecent">最近有信号日</button><button type="button" id="erLatest">最新收盘</button></div></div>
      <div class="cycle-filters"><label>当日策略<select id="erDailyRule"></select></label><label>股票代码或名称<input id="erStock" type="search" placeholder="代码或简称"></label><label>模拟成交账户<select id="erAccount"><option value="year">当年独立账户</option><option value="holdout">连续留出账户</option><option value="forward">冻结后前向账户</option></select></label></div>
      <p id="erDayStatus" class="ix-status" role="status"></p><div id="erMarket" class="cycle-market"></div>
      <div id="erPicks"></div><details class="ix-stages"><summary>当天盘面如何筛选</summary><div id="erDiagnostics"></div></details>
    </section>
    <section class="card cycle-section" id="erAudit" hidden>
      <details class="ix-stages"><summary>规则、选型、交易费用与数据来源</summary><div id="erMethod"></div></details>
      <div class="iex-downloads"><a href="api/all/event-round-trades.csv" download>下载逐笔交易 CSV</a><a href="api/all/event-round-equity.csv" download>下载每日净值 CSV</a></div>
    </section>`;

  function verdict(p, s, h) {
    if (p.id === 'holdout' && selected(s) && h.confirmatoryPass === true) return '正式预选达标';
    if (h.rawFourPass) {
      if (!h.completeCoverage || h.unverified > 0) return '四项达标，覆盖待核';
      return p.id === 'holdout' && !selected(s) ? '对照数值达标' : '四项数值达标';
    }
    return !Number.isFinite(h.netReturn) ? '行情待核' : h.closed < 30 ? '平仓不足 30 笔' : '未同时达标';
  }

  function dataTable(first, entries, title) {
    if (!entries.length) return make('p', '该条件下没有符合的策略。', 'iex-empty');
    const wrap = make('div', null, 'table-wrap'), table = make('table');
    table.setAttribute('aria-label', title);
    const header = table.createTHead().insertRow();
    for (const name of [first, ...tableColumns]) {
      const th = make('th', name); th.scope = 'col'; header.append(th);
    }
    const body = table.createTBody();
    for (const {p,s,h,heading,sub} of entries) {
      const row = body.insertRow(), name = make('th', heading);
      name.scope = 'row'; name.append(make('small', sub, 'ab-muted')); row.append(name);
      const values = [number(h.closed), pct(h.winRate), payoff(h.payoff), pct(h.netReturn,true),
        number(h.hitDays)+' / '+number(h.settledDays), pct(h.dateHitRate), pct(h.maxDrawdown), verdict(p,s,h)];
      values.forEach((v,i) => {
        const td = row.insertCell(); td.textContent = v; td.dataset.col = tableColumns[i];
        if (i === 0) td.append(make('small', '盈利 '+number(h.wins)+' 笔', 'ab-muted'));
        if (i === values.length-1 && (h.missingDays > 0 || h.unverified > 0))
          td.append(make('small', '缺档 '+number(h.missingDays)+' 日，待核 '+number(h.unverified)+' 笔', 'ab-muted'));
      });
    }
    wrap.append(table); return wrap;
  }

  function drawComparison() {
    const p = periods.get(id('Period').value), sid = id('Rule').value, mode = id('Result').value;
    id('CompareNote').textContent = periodName(p)+' · '+range(p)+'。达标要求为至少 30 笔平仓、胜率严格超过 60%、盈亏比至少 1.5 倍、组合扣费收益为正。';
    const entries = ordered().filter(s => (!sid || sid === s.id) && p.stats[s.id] &&
      (mode === 'all' || (mode === 'selected' ? selected(s) : p.stats[s.id].rawFourPass)))
      .map(s => ({p,s,h:p.stats[s.id],heading:s.name,sub:kind(s)}));
    id('Rows').replaceChildren(dataTable('策略', entries, periodName(p)+'策略对比'));
  }
  function drawYears() {
    const s = specs.get(id('Annual').value);
    const rows = report.periods.filter(p => year(p) && p.stats[s.id]).sort((a,b) => b.id.localeCompare(a.id))
      .map(p => ({p,s,h:p.stats[s.id],heading:periodName(p),sub:p.start+' 至 '+p.end}));
    id('Years').replaceChildren(dataTable('年度', rows, s.name+'各年独立回测'));
  }
  function overview() {
    const p = periods.get('holdout'), s = specs.get(primary), recent = report.periods.filter(year).at(-1);
    const newSpecs = ordered().filter(t => t.kind !== 'baseline');
    const passed = newSpecs.filter(t => p.stats[t.id]?.confirmatoryPass), numeric = newSpecs.filter(t => p.stats[t.id]?.rawFourPass);
    id('Range').textContent = report.start+' 至 '+report.asOf+' · '+number(report.dates.length)+' 个交易日 · '+number(newSpecs.length)+' 套新策略与 1 套原基线';
    const confirmed = passed.length ? '正式预选达标 '+passed.map(t=>t.name).join('、') : '正式预选达标 0 套';
    id('Summary').textContent = '连续留出 '+p.start+' 至 '+p.end+'，'+confirmed+'。新策略中四项数值同时达标 '+numeric.length+' 套'+
      (numeric.length?'（'+numeric.map(t=>t.name).join('、')+'）':'')+'。';
    const area = id('Primary'); area.replaceChildren();
    if (s) {
      const h = p.stats[s.id];
      area.append(make('h3','预选策略 · '+s.name));
      para(area, '留出平仓 '+number(h.closed)+' 笔，盈利 '+number(h.wins)+' 笔，胜率 '+pct(h.winRate)+'，盈亏比 '+payoff(h.payoff)+
        '，扣费组合收益 '+pct(h.netReturn,true)+'，最大回撤 '+pct(h.maxDrawdown)+'。');
      if (recent?.stats[s.id]) {
        const y = recent.stats[s.id];
        para(area, periodName(recent)+'截至 '+recent.end+'，平仓 '+number(y.closed)+' 笔，胜率 '+pct(y.winRate)+'，盈亏比 '+payoff(y.payoff)+'，组合扣费收益 '+pct(y.netReturn,true)+'。');
      }
    }
    const original = [...specs.values()].find(t => t.kind === 'baseline');
    if (original) {
      const b = p.stats[original.id];
      id('Baseline').textContent = '原基线“预增顺势放量”上轮留出胜率 63.93%。沿用相同选股和成交规则，本轮连续留出平仓 '+number(b.closed)+' 笔，胜率 '+pct(b.winRate)+
        '，盈亏比 '+payoff(b.payoff)+'，扣费收益 '+pct(b.netReturn,true)+'，回撤 '+pct(b.maxDrawdown)+'，命中 '+number(b.hitDays)+' / '+number(b.settledDays)+' 日'+
        (b.rawFourPass?'，满足四项数值门槛。':'。')+(recent?'原基线 '+periodName(recent)+'独立账户胜率 '+pct(recent.stats[original.id]?.winRate)+'。':'');
    }
    if (recent) {
      const annualPass = report.strategies.filter(t => recent.stats[t.id]?.rawFourPass);
      para(area,periodName(recent)+'四项同时达标 '+annualPass.length+' / '+report.strategies.length+' 套'+
        (annualPass.length?'（'+annualPass.map(t=>t.name).join('、')+'）':'')+'。');
    }
    para(area,report.validationNote);
  }
  function methods() {
    const host = id('Method'); host.replaceChildren();
    const list = make('ul',null,'ab-list');
    for (const s of ordered()) {
      const li = make('li'), name = make('b',s.name+' · '+kind(s)+'　');
      li.append(name, document.createTextNode(s.rule), make('small','　止盈 '+pct(s.take*100)+'，止损 '+pct(s.stop*100)+'，持有上限 '+s.hold+' 个交易日。','ab-muted')); list.append(li);
    }
    host.append(list);
    for (const text of report.method) para(host,text);
    const coverage = report.coverage?.byStrategy?.[primary];
    if (coverage) para(host,'正式预选策略可判定 '+number(coverage.observed)+' / '+number(coverage.sessions)+' 个交易日，公告目录完整 '+number(coverage.catalogDays)+' 日，出现信号 '+number(coverage.signalDays)+' 日。');
    const sourceList = make('div',null,'iex-downloads');
    for (const src of report.sources || []) { const a = external(src.url,src.name); if(a)sourceList.append(a); }
    host.append(sourceList);
    const receipt = make('details',null,'ix-stages');receipt.append(make('summary','查看预选封存凭证'));
    for (const [label, key] of [['规则','rulesSha256'],['预选','selectionSha256'],['公告目录','catalogSha256']]) {
      const p = make('p',label+' SHA-256 '), c = make('code',report[key]); c.style.overflowWrap = 'anywhere'; p.append(c); receipt.append(p);
    }
    if (report.selection.lockedAt) para(receipt,'封存于 '+report.selection.lockedAt+'。');
    host.append(receipt);
  }

  function stockCard(date, candidate, account) {
    const c = candidate, rule = specs.get(c.strategy), trade = account === 'holdout' ? c.holdoutTrade : account === 'forward' ? c.forwardTrade : c.trade;
    const card = make('article',null,'card er-stock'), title = make('h3',c.name+' · '+c.code), k = make('button','查看个股 K 线','method-btn');
    k.type = 'button';
    k.addEventListener('click',()=>window.researchCandles.openCandidate(date,{...c,trade},rule.name));
    const header = make('div',null,'cycle-heading');header.append(title,k);card.append(header);
    para(card,rule.name+' · 当日排名 '+c.rank+' · 收盘 '+number(c.close,2)+' 元 · 当日 '+pct(c.change,true));
    const family = c.announcementFamily === 'buyback' ? '首次回购' : '业绩预增';
    const p = make('p',family+' · '+c.announcementDate+'　');
    const a = external(c.sourceUrl,c.announcementTitle || '公告原文');
    p.append(a || document.createTextNode(c.announcementTitle||'公告原文链接待核'));card.append(p);
    para(card,'公告后第 '+c.confirmationLag+' 个交易日确认 · 首个确认日 '+c.firstConfirmationDate+
      ' · 量比 '+number(c.metrics?.['量比'],2)+' · 事件相对沪深 300 涨幅 '+number(c.metrics?.['事件相对指数(百分点)'],2)+' 个百分点。');
    if (trade) {
      const bits = [trading(trade)];
      if (trade.entryDate && trade.entryShares > 0) bits.push(trade.entryDate+' 买入 '+number(trade.entryShares)+' 股');
      if (trade.exitDate && ['closed','closedUnverified'].includes(trade.status)) bits.push(trade.exitDate+' 卖出');
      if (Number.isFinite(trade.netPct)) bits.push('扣费收益 '+pct(trade.netPct,true));
      if (trade.reason) bits.push(trade.reason);
      para(card,bits.join(' · '));
    } else para(card,'该信号在所选账户区间外。');
    return card;
  }
  function drawDay() {
    const date = id('Date').value, sid = id('DailyRule').value, term = id('Stock').value.trim().toLowerCase(), dates = report.dates;
    const d = report.daily[date], area = id('Picks'), diag = id('Diagnostics'), market = id('Market');
    area.replaceChildren(); diag.replaceChildren(); market.replaceChildren();
    id('Prev').disabled = !dates.some(v=>v<date);
    id('Next').disabled = !dates.some(v=>v>date);
    id('Latest').disabled = date === dates.at(-1);
    id('Recent').disabled = ![...dates].reverse().some(v => eligiblePicks(v,sid,term).length);
    const asof = document.getElementById('asof');
    if (asof && !root.closest('[hidden]')) asof.textContent = date || report.asOf;
    if (!d) {
      id('DayStatus').textContent = dayString(date) ? '该日期没有交易日收盘记录。可切换到相邻交易日。':'请选择收盘日期。'; return;
    }
    const picks = eligiblePicks(date,sid,term);
    const rules = sid ? [specs.get(sid)] : ordered();
    const incomplete = rules.filter(s=>d.coverage?.[s.id]?.complete!==true);
    const observed = {historical:'历史回测',forward:'冻结后前向记录',retrospective:'事后补录，未计入前向成绩',missing:'当日归档缺失'};
    id('DayStatus').textContent = date+' · '+(observed[d.observationStatus]||'行情归档')+' · '+number(picks.length)+' 笔入选，'+
      number(new Set(picks.map(c=>c.code)).size)+' 只股票'+(incomplete.length?' · '+incomplete.length+' 套规则的筛选输入缺档。':'。');
    const m = d.market;
    if (Number.isFinite(m?.close)) {
      const numbers = make('dl',null,'cycle-numbers');
      for (const [key,value] of [['沪深 300',number(m.close,2)],['指数日涨跌',pct(m.change,true)],['20 日均线',number(m.ma20,2)],
        ['主板上涨占比',pct(m.breadth)],['昨日上涨占比',pct(m.priorBreadth)],['可筛主板股票',number(m.eligible)+' 只']]) {
        const n = make('div');n.append(make('dt',key),make('dd',value)); numbers.append(n);
      }
      market.append(numbers);
    }
    const emotion = make('a','查看当日主板情绪周期');
    emotion.href = '?researchTab=emotion&emotionDate='+encodeURIComponent(date)+'#index-strategy';market.append(emotion);
    if (!picks.length) para(area,term ? '该日期没有匹配这只股票的入选记录。' : incomplete.length ? '现有记录中没有可核实的入选，部分筛选输入缺档。':'当天没有触发所选策略。可用“最近有信号日”查看最近一次入选。','iex-empty');
    else for (const c of picks) area.append(stockCard(date,c,id('Account').value));
    const list = make('ul',null,'ab-list');
    for (const s of rules) {
      const cov = d.coverage?.[s.id],msg = d.diagnostics?.[s.id];
      list.append(make('li',s.name+'　'+(msg||'未归档当日筛选结果')+'　'+(cov?.sourceComplete?'公告目录完整':'公告目录覆盖待核')));
    }
    diag.append(list);
  }
  function eligiblePicks(date,sid,term) {
    return (report.daily[date]?.candidates||[]).filter(c => (!sid || sid===c.strategy) && (!term || (c.code+' '+c.name).toLowerCase().includes(term)));
  }
  function setDate(date) {
    if (!date) return;
    id('Date').value = date;setQuery('eventDate',date);drawDay();
  }
  function setup() {
    specs = new Map(report.strategies.map(s=>[s.id,s]));
    periods = new Map(report.periods.map(p=>[p.id,p]));
    primary = report.selection.primary;
    const years = [...report.periods].filter(year).reverse();
    const periodOpts = [periods.get('holdout'),...years,...report.periods.filter(p=>!year(p)&&p.id!=='holdout')].filter(Boolean);
    opts(id('Period'),periodOpts.map(p=>[p.id,periodName(p)]),query('eventPeriod')||'holdout');
    const choices = ordered().map(s=>[s.id,s.name]);
    opts(id('Rule'),[['','全部策略'],...choices],query('eventRule')||'');
    opts(id('Annual'),choices,query('eventAnnual')||primary);
    opts(id('DailyRule'),[['','全部策略'],...choices],query('eventPick')||'');
    if (['all','four','selected'].includes(query('eventResult'))) id('Result').value=query('eventResult');
    if (['year','holdout','forward'].includes(query('eventAccount'))) id('Account').value=query('eventAccount');
    if (!periods.has('forward')) id('Account').querySelector('[value=forward]').disabled=true;
    const date = id('Date');date.min=report.start;date.max=report.asOf;
    date.value = dayString(query('eventDate')) ? query('eventDate') : report.asOf;
    overview();drawComparison();drawYears();drawDay();methods();
    for (const key of ['Overview','Compare','Daily','Audit']) id(key).hidden=false;
    id('Load').hidden=true;id('Retry').hidden=true;
  }
  async function show() {
    if (report) { drawDay(); return; }
    if (request) return request;
    id('Load').hidden=false;id('Retry').hidden=true;
    id('Load').textContent='正在读取近五年公告与逐日行情…';
    request=(async()=>{
      try {
        const response=await pagesFetch('/api/all/event-round',{cache:'no-cache'});
        if (!response.ok) throw Error('HTTP '+response.status);
        const payload=await response.json();
        if (!payload?.selection || !payload?.dates?.length || !Array.isArray(payload?.strategies) || !payload?.periods?.some(p=>p.id==='holdout') || !payload.daily?.[payload.dates[0]]) throw Error('报告缺少必要字段');
        report=payload;setup();
      } catch (err) {
        report=null;id('Load').hidden=false;id('Load').textContent='读取公告策略报告失败（'+err.message+'）。';id('Retry').hidden=false;
      } finally { request=null; }
    })();
    return request;
  }
  for (const [name,key,draw] of [['Period','eventPeriod',drawComparison],['Rule','eventRule',drawComparison],['Result','eventResult',drawComparison],['Annual','eventAnnual',drawYears],['DailyRule','eventPick',drawDay],['Account','eventAccount',drawDay]]) {
    id(name).addEventListener('change',()=>{if (!report) return;setQuery(key,id(name).value);draw();});
  }
  id('Date').addEventListener('change',()=>{if(report){setQuery('eventDate',id('Date').value);drawDay();}});
  id('Stock').addEventListener('input',()=>{if(report)drawDay();});
  id('Prev').addEventListener('click',()=>setDate(report.dates.filter(d=>d<id('Date').value).at(-1)));
  id('Next').addEventListener('click',()=>setDate(report.dates.find(d=>d>id('Date').value)));
  id('Latest').addEventListener('click',()=>setDate(report.asOf));
  id('Recent').addEventListener('click',()=>{
    const sid=id('DailyRule').value, term=id('Stock').value.trim().toLowerCase();
    setDate([...report.dates].reverse().find(d=>eligiblePicks(d,sid,term).length));
  });
  id('Retry').addEventListener('click',show);
  window.EventRoundResearch={show};
  window.addEventListener('events-enter',show);
  document.addEventListener('events-enter',show);
  if (!root.closest('[hidden]')) show();
})();
