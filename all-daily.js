'use strict';
window.AllMarketDaily = (() => {
  const methods = {
    risk: ['月末月初低价趋势（风控）', '月末 25 日起或月初 1–3 日，收盘价 2–10 元、高于 60 日均线，近 20 日涨幅 0–20%。市场宽度至少 55%，沪深 300 距 20 日高点跌幅小于 5%。', '近 5 日涨跌（%）'],
    gap: ['跳空回补（基线）', '较昨收低开至少 2%，收盘回到昨收或更高。', '向下跳空（%）'],
    rsi2: ['短期超卖反转', 'RSI(2) 不高于 8，收盘高于 200 日均线。', 'RSI(2)'],
    hammer: ['恐慌下影反弹', '收盘跌幅至少 3%，下影占振幅至少一半，成交量至少为 20 日均量的 1.5 倍。', '下影占比（%）'],
    pullback: ['趋势缩量回踩', '20 日均线高于 60 日均线，收盘重新站上 20 日均线，成交量低于 20 日均量。', '距 20 日均线（%）'],
    tail: ['截面超跌翻红', '过去 5 日收益排在市场最低 5%，当日收盘高于开盘。', '近 5 日涨跌（%）']
  };
  const stepLabels = {
    risk:['可计算 60 日均线','收盘价 2–10 元','站上自身 60 日线','近 20 日涨幅 0–20%'],
    gap:['有可比昨收','开盘低于昨收至少 2%','收盘回到昨收或更高'],
    rsi2:['有 200 根日线','RSI(2) ≤ 8','收盘站上 200 日线'],
    hammer:['有 20 根日线','收盘跌幅至少 3%','下影占振幅至少一半','成交量至少为 20 日均量的 1.5 倍'],
    pullback:['有 60 根日线','20 日线高于 60 日线','昨收不高于昨日 20 日线','今收站上 20 日线','量低于 20 日均量'],
    tail:['有 5 日涨跌幅','涨幅排在最低 5%','收盘高于开盘']
  };
  const stateNames = {closed:'已平仓', open:'持有中', pending:'待验证', unfilled:'未成交', unavailable:'退出受限'};
  const sourceNames = {history:'历史逐日回放', recent:'近期行情回放', forward:'前向留档'};
  const number = (n, digits = 0) => Number.isFinite(n) ? n.toLocaleString('zh-CN', {minimumFractionDigits:digits, maximumFractionDigits:digits}) : '—';
  const pct = (n, signed = false) => Number.isFinite(n) ? (signed && n > 0 ? '+' : '') + number(n, 2) + '%' : '—';
  const colorClass = n => n > 0 ? 'pos' : n < 0 ? 'neg' : '';
  function exchange(code) {
    return code.startsWith('6') ? '沪市' : /^[489]/.test(code) ? '北交所' : '深市';
  }
  function el(tag, text, className) {
    const elem = document.createElement(tag);
    if (text != null) elem.textContent = text;
    if (className) elem.className = className;
    return elem;
  }
  async function get(path, options) {
    const response = await pagesFetch(path, {cache:'no-store', ...options});
    if (!response.ok) throw Error('HTTP ' + response.status);
    return response.json();
  }
  let active;
  function mount(container) {
    if (active?.container === container) { active.header(); return; }
    active?.dispose();
    const card = el('section', null, 'card tape-workspace');
    card.innerHTML = `
      <div class="card-head tape-head"><div><h2>收盘选股</h2><p data-ui="range">正在读取可查日期…</p></div><button data-ui="refresh" class="pill">读取最新收盘记录</button></div>
      <div class="tape-datebar"><label>选股日期<input type="date" data-ui="date" aria-label="选股日期"></label>
        <div class="tape-datebuttons"><button data-ui="prev">上一可查交易日</button><button data-ui="next">下一可查交易日</button><button data-ui="latest">最新收盘</button></div>
        <strong data-ui="kind" class="tape-kind"></strong></div>
      <p class="caption" data-ui="progress" role="status"></p>
      <p class="tape-notice" data-ui="notice" role="status" hidden></p>
      <div data-ui="day" hidden><p class="caption" data-ui="sourceSummary"></p>
        <section class="tape-market"><div class="tape-section-title"><h3>全 A 盘面参考</h3><strong class="tape-regime" data-ui="regime"></strong></div>
          <div class="tape-market-grid">
            <div class="tape-distribution"><span>上涨 / 平盘 / 下跌家数</span><b data-ui="distribution"></b>
              <div class="tape-breadth-bar" aria-hidden="true"><i></i><i></i><i></i></div><small data-ui="coverage"></small></div>
            <div><span>站上 60 日均线</span><b data-ui="breadth"></b><small data-ui="eligible"></small></div>
            <div><span>沪深 300 涨跌</span><b data-ui="indexChange"></b><small data-ui="indexClose"></small></div>
            <div><span>沪深 300 距 20 日高点</span><b data-ui="drawdown"></b><small>相对最高收盘点位</small></div>
          </div><p class="caption" data-ui="regimeRule"></p></section>
        <section class="tape-selection"><h3>选股方式</h3>
          <div class="tape-modes" role="group" aria-label="选股方式"><button value="market">主板条件选股</button><button value="follow">跟随当日盘面</button><button value="manual">固定策略</button></div>
          <div data-ui="strategies" class="daily-strategies" role="group" aria-label="固定选股策略" hidden></div>
          <p class="tape-rule" data-ui="rule"></p>
          <div class="fixed-diagnostics" data-ui="fixed" hidden><strong data-ui="fixedReason" role="status"></strong>
            <div data-ui="gates" class="fixed-gates"></div>
            <details data-ui="steps"><summary>归档诊断 · 原股票池各条件剩余数</summary><ol data-ui="stepList"></ol></details></div>
          <div class="tape-filters">
            <label data-ui="rangeFilter">当日涨跌幅（%）<span class="tape-limit"><input data-ui="min" aria-label="最低涨跌幅" type="number" step="any" value="0" placeholder="不限"><span>至</span><input data-ui="max" aria-label="最高涨跌幅" type="number" step="any" placeholder="不限"></span></label>
            <label data-ui="volumeFilter">最低量比（倍）<input data-ui="volume" type="number" min="0" step="any" value="1.5" placeholder="不限"></label>
            <label data-ui="directionFilter">当日涨跌<select data-ui="direction"><option value="all">全部方向</option><option value="up">上涨</option><option value="down">下跌</option><option value="flat">平盘</option></select></label>
            <label>相对沪深 300<select data-ui="relative"><option value="all">不限强弱</option><option value="above">强于指数</option><option value="below">弱于指数</option></select></label>
            <label data-ui="sortFilter">排列顺序<select data-ui="sort"><option value="volumeRatio">量比从高到低</option><option value="change">涨幅从高到低</option><option value="code">按股票代码</option></select></label>
            <label data-ui="budgetFilter" hidden>按收盘净值查看名额<select data-ui="budget"><option value="all">全体信号</option><option value="100000">10 万元</option><option value="1000000">100 万元</option></select></label>
            <label>查找股票<input type="search" data-ui="search" placeholder="名称或代码" aria-label="搜索全 A 股候选"></label>
          </div>
        </section>
        <section class="tape-results"><div class="tape-section-title"><h3>选股结果与日期命中率</h3><span data-ui="asOf" class="caption"></span></div>
          <div data-ui="metrics" class="tape-results-grid" aria-live="polite"></div>
          <p class="caption" data-ui="definition"></p><p class="caption" data-ui="cohort"></p>
          <div class="table-wrap"><table><thead><tr></tr></thead><tbody></tbody></table></div>
          <div class="tape-pages"><span data-ui="rowCount"></span><span><button data-ui="pagePrev">上一页</button><button data-ui="pageNext">下一页</button></span></div>
        </section>
        <details class="daily-archive"><summary>行情来源与计算口径</summary><p class="caption" data-ui="source"></p><p class="caption" data-ui="diag"></p></details>
      </div>`;
    const paper = el('div'); paper.hidden = true;
    container.replaceChildren(card, paper);
    const paperRefresh = window.PaperDaily?.(paper);
    const ui = Object.fromEntries([...card.querySelectorAll('[data-ui]')].map(e => [e.dataset.ui,e]));
    const modes = [...card.querySelector('.tape-modes').children];
    const tableHead = card.querySelector('thead tr'), body = card.querySelector('tbody');
    const bars = [...card.querySelector('.tape-breadth-bar').children];
    const pageSize = 40;
    let calendar, snapshot, tape, tapeError, loadingTape, ticket=0, calendarTicket=0, timer, stopped=false, page=0, followLatest=true;
    const query=new URL(location.href).searchParams;
    const requestedDate=query.get('date'), requestedStrategy=query.get('strategy');
    const manualRequested=Object.prototype.hasOwnProperty.call(methods,requestedStrategy);
    let mode=manualRequested?'manual':'market', strategy=manualRequested?requestedStrategy:'risk', chosenDate='', relativeByMode={market:'above',follow:'all',manual:'all'};
    function header() {
      if (container.hidden) return;
      document.getElementById('asofLabel').textContent = '选股日期';
      document.getElementById('asof').textContent = chosenDate || '载入中';
      document.getElementById('subtitle').textContent = '按所选交易日的收盘盘面筛选沪深主板股票，逐只核对模拟结果。';
    }
    function neighbors() {
      const dates = calendar?.dates || [];
      const prev = dates.findLast(d => d < chosenDate), next = dates.find(d => d > chosenDate);
      for (const [btn, value] of [[ui.prev,prev],[ui.next,next],[ui.latest,calendar?.latest]]) {
        btn.disabled = !value || value === chosenDate;
        btn.title = value || '';
        btn.onclick = () => selectDate(value);
      }
    }
    function message(text) {
      ui.notice.textContent = text; ui.notice.hidden = !text;
    }
    function marketView() {
      const m = snapshot.market || {}, t = snapshot.tape || {};
      ui.regime.textContent = t.label || '市场状态待确认';
      ui.regime.dataset.regime = t.regime || 'unknown';
      ui.regimeRule.textContent = t.reason || '';
      const split = [m.advancing,m.unchanged,m.declining], total=split.reduce((a,b) => a + (b || 0),0);
      ui.distribution.textContent = split.map(n => number(n)).join(' / ');
      bars.forEach((bar,i) => {bar.style.width = (total ? split[i]/total*100 : 0) + '%';});
      ui.coverage.textContent = '有效收盘 ' + number(m.covered) + ' 只' + (Number.isFinite(m.unknown) && m.unknown ? ' · 涨跌未知 ' + number(m.unknown) + ' 只' : '');
      ui.breadth.textContent = pct(m.breadth);
      ui.eligible.textContent = number(m.above60) + ' / ' + number(m.eligible60) + ' 只有可用均线';
      ui.indexChange.textContent = pct(m.indexChange,true); ui.indexChange.className = colorClass(m.indexChange);
      ui.indexClose.textContent = '收盘 ' + number(m.indexClose,2) + ' 点';
      ui.drawdown.textContent = pct(m.indexDrawdown20,true);
      ui.source.textContent = snapshot.sourceNote || sourceNames[snapshot.kind] || '';
      if (snapshot.inputVersion?.rosterAsOf) ui.source.textContent += ' 股票池版本 '+snapshot.inputVersion.rosterAsOf+'，选股使用的行情批次截至 '+snapshot.inputVersion.priceCacheAsOf+'。';

      const meta=snapshot.meta;
      ui.diag.textContent = meta?.byExchange ? Object.entries(meta.byExchange).map(([key,v]) => ({SH:'沪市',SZ:'深市',BJ:'北交所'}[key] || key) + ' ' + number(v.covered) + ' / ' + number(v.listed)).join('　')
        + '。' + (meta.rosterSource || '') + '。MA200 历史不足 ' + number(meta.insufficient200) + ' 只。缺当日日线代码 ' + (Object.keys(meta.missingCodes || {}).join('、') || '无') + '。' : '';
    }
    function method(id) {
      const defs=calendar?.strategyDefinitions;
      const def=Array.isArray(defs)?defs.find(s=>s.id===id):defs?.[id];
      const base=methods[id] || [];
      return {name:def?.name || base[0] || '', rule:def?.rule || base[1] || '', factor:def?.factor || base[2] || '信号指标', exit:def?.exitName || ''};
    }
    function currentStrategy() {
      return mode === 'follow' ? snapshot?.tape?.strategy : strategy;
    }
    function rememberStrategy() {
      const url=new URL(location.href);
      if(mode==='manual') url.searchParams.set('strategy',strategy);
      else url.searchParams.delete('strategy');
      history.replaceState(history.state,'',url);
    }
    function explainStrategy(id, group, isMarket) {
      ui.fixed.hidden=isMarket || !id;
      if (ui.fixed.hidden) return;
      const counts=snapshot.fixedDiagnostics?.[id], labels=stepLabels[id] || [];
      const m=snapshot.market || {}, messages=[], gates=[];
      const n=group?.matching, available=group?.available!==false && Number.isInteger(n);
      if (!available) {
        messages.push(group?.availabilityNote || '该日缺少可核验的策略名单。');
      } else if (id==='risk') {
        const day=Number(snapshot.date.slice(-2)), inWindow=day<=3 || day>=25;
        const enoughBreadth=Number.isFinite(m.breadth)?m.breadth>=55:null;
        const calm=Number.isFinite(m.indexDrawdown20)?m.indexDrawdown20>-5:null;
        const unmet=[];
        if (!inWindow) unmet.push('日期在每月 4–24 日，未到选股窗口');
        if (enoughBreadth===false) unmet.push('市场宽度 '+pct(m.breadth)+' 低于 55%');
        if (calm===false) unmet.push('沪深 300 距 20 日高点 '+pct(m.indexDrawdown20)+'，跌幅达到或超过 5%');
        const raw=counts?.at(-1);
        if (unmet.length && n===0) {
          messages.push('当日无信号。'+unmet.join('；')+'。');
          if (Number.isInteger(raw)) messages.push('原股票池中，价格与趋势条件通过 '+number(raw)+' 只。');
        } else if(n===0 && raw===0) messages.push('当日无信号。没有股票同时满足价格和趋势条件。');
        const mark=v=>v==null?'缺数据':v?'通过':'未通过';
        gates.push('日期窗口 '+mark(inWindow)+'（'+day+' 日）',
          '市场宽度 '+mark(enoughBreadth)+'（'+pct(m.breadth)+'，要求 ≥55%）',
          '指数回撤 '+mark(calm)+'（'+pct(m.indexDrawdown20)+'，要求 >−5%）');
      } else if (n===0 && counts) {
        const i=counts.indexOf(0);
        if (i>=0) messages.push('当日无信号。'+(i===0?'没有股票满足「'+labels[i]+'」':number(counts[i-1])+' 只通过前面各项，其中 0 只满足「'+labels[i]+'」')+'。');
      }
      if (available && !messages.length) {
        if (n===0) messages.push('当日沪深主板名单为 0 只。');
        else {
          const closed=group.closed || 0;
          messages.push('当日主板入选 '+number(n)+' 只。');
          if (closed) messages.push('已平仓 '+number(closed)+' 只，其中 '+number(group.wins)+' 只扣费盈利。');
          if (group.open) messages.push(number(group.open)+' 只模拟持有中。');
          if (group.pending) messages.push(number(group.pending)+' 只等待下一交易日开盘。');
          if (group.unfilled) messages.push(number(group.unfilled)+' 只未成交。');
          if (group.unavailable) messages.push(number(group.unavailable)+' 只缺后续证据。');
          if (!closed) messages.push('已平仓样本为零，命中率暂无数值。');
        }
      }
      ui.fixedReason.textContent=messages.join(' ');
      ui.gates.replaceChildren(...gates.map(g=>el('span',g)));
      ui.gates.hidden=!gates.length;
      ui.steps.hidden=!available || !counts;
      ui.stepList.replaceChildren(...(counts || []).map((v,i)=>{
        const li=el('li');li.append(el('span',labels[i]),el('b',number(v)+' 只'));return li;
      }));
    }
    function settings() {
      const market = mode === 'market', id = currentStrategy(), s = snapshot?.strategies?.[id];
      modes.forEach(b => b.setAttribute('aria-pressed',String(b.value === mode)));
      ui.strategies.hidden = mode !== 'manual';
      ui.strategies.replaceChildren();
      if (mode === 'manual') for (const key of Object.keys(methods)) {
        const button = el('button',null,'daily-choice');
        const group=snapshot?.strategies?.[key];
        button.append(el('span',method(key).name),el('strong',group?.available===false?'样本不足':number(group?.matching)+' 只'));
        button.setAttribute('aria-pressed',String(key === id));
        button.onclick = () => { strategy=key; rememberStrategy(); page=0; ui.budget.value='all'; settings(); results(); };
        ui.strategies.append(button);
      }
      explainStrategy(id,s,market);
      ui.directionFilter.hidden=market;
      ui.rangeFilter.hidden=ui.volumeFilter.hidden=ui.sortFilter.hidden=!market;
      ui.budgetFilter.hidden=market || id !== 'risk' || !snapshot || (!snapshot.budgetSlots && !(snapshot.kind === 'forward' && s?.matching === 0));
      ui.sourceSummary.textContent = snapshot?.kind==='recent' ? (snapshot.sourceNote || '近期行情按可取得的股票池回放。')
        : snapshot?.kind==='forward' && mode!=='manual' ? '当日固定策略名单已留档。当前盘面筛选使用所选日期的收盘行情。' : '';
      ui.rule.textContent = market ? '从沪深主板有效行情中筛选。量比为当日成交量除以前 20 根有效日线的平均成交量。'
        : '选股范围为沪深主板。'+(mode === 'follow' ? (id ? '当日盘面选用' + method(id).name + '。' : '当日盘面缺少可用入选规则。') : '')
          + (s?.rule || method(id).rule);
    }
    function metric(label,value,detail) {
      const block=el('div'); block.append(el('span',label),el('b',value),el('small',detail)); return block;
    }
    function resetResult(text) {
      ui.metrics.replaceChildren(); ui.cohort.textContent=ui.asOf.textContent=ui.rowCount.textContent='';
      body.replaceChildren(); tableHead.replaceChildren(); ui.pagePrev.disabled=ui.pageNext.disabled=true;
      const cell=body.insertRow().insertCell(); cell.className='empty'; cell.textContent=text;
    }
    function results() {
      if (!snapshot) return;
      const market=mode==='market', id=currentStrategy(), group=snapshot.strategies?.[id];
      ui.definition.textContent = market ? '信号日后第一个交易日开盘模拟进入，第二个交易日收盘退出，双边扣费合计 0.31%。'
        : '按所选策略的模拟进出规则扣费，盈利记为命中。只统计已平仓的股票。'+(method(id).exit?'退出方式为'+method(id).exit+'。':'');
      if (!market && group?.available===false) {resetResult(group.availabilityNote || '该日指标历史不足，无法生成可靠名单。');return;}
      if (!market && mode==='follow' && !id) {resetResult('当日盘面没有触发跟随规则。可切换至主板条件选股或固定策略。');return;}
      if (!market && !group) {resetResult('该日没有可核验的完整策略名单。'); return;}
      if (market && !tape) {resetResult(tapeError ? '读取全市场逐股行情失败，'+tapeError : '正在读取当日全市场行情…'); return;}
      const raw = market ? tape.rows.filter(Quant.isMainBoard) : (group?.picks || []);
      const optional = input => input.value === '' ? null : input.valueAsNumber;
      const min=optional(ui.min), max=optional(ui.max), volume=optional(ui.volume);
      if (market && ([ui.min,ui.max,ui.volume].some(input=>input.validity.badInput) || (min!=null && max!=null && min>max) || (volume!=null && volume<0))) {
        resetResult('最低涨幅应不高于最高涨幅，最低量比需为非负数。'); return;
      }
      const q=ui.search.value.trim().toLowerCase(), rel=ui.relative.value, index=snapshot.market?.indexChange;
      const eligible=(!ui.budgetFilter.hidden && ui.budget.value!=='all') ? new Set(snapshot.budgetSlots?.[ui.budget.value] || []) : null;
      const subset=raw.filter(r=>{
        if (eligible && !eligible.has(r.code)) return false;
        if (q && !(String(r.code)+' '+(r.name || '')).toLowerCase().includes(q)) return false;
        if (rel!=='all' && (!Number.isFinite(r.change) || !Number.isFinite(index) || (rel==='above' ? r.change<=index : r.change>=index))) return false;
        if (market) return (min==null || (Number.isFinite(r.change) && r.change>=min)) && (max==null || (Number.isFinite(r.change) && r.change<=max)) && (volume==null || (Number.isFinite(r.volumeRatio) && r.volumeRatio>=volume));
        return ui.direction.value==='all' || (ui.direction.value==='up' && r.change>0) || (ui.direction.value==='down' && r.change<0) || (ui.direction.value==='flat' && r.change===0);
      });
      if (market) {const key=ui.sort.value;subset.sort((a,b)=>(key==='code'?0:(b[key]??-Infinity)-(a[key]??-Infinity)) || String(a.code).localeCompare(String(b.code)));}
      const closed=subset.filter(r => r.status==='closed' && Number.isFinite(r.netReturn));
      const wins=closed.filter(r=>typeof r.win==='boolean' ? r.win : r.netReturn>0).length;
      const open=subset.filter(r=>r.status==='open' || r.status==='pending').length;
      const missed=subset.filter(r=>r.status==='unfilled').length, unavailable=subset.filter(r=>r.status==='unavailable').length;
      const count = subset.length;
      let rate=closed.length ? pct(wins/closed.length*100) : '待验证';
      if (!count) rate=raw.length?'无匹配':'无信号';
      else if (!closed.length && missed===count) rate='无成交';
      else if (!closed.length && unavailable && !open) rate='待核验';
      ui.asOf.textContent=(market?tape.asOf:snapshot.asOf) ? '验证截至 '+(market?tape.asOf:snapshot.asOf) : '';
      ui.metrics.replaceChildren(metric('所选日个股命中率',rate,closed.length ? '扣费盈利 '+number(wins)+' / 已平仓 '+number(closed.length)+' 只' : count ? missed===count ? '当日入选股均未成交' : '已平仓样本为零' : raw.length ? '当前附加条件匹配 0 只' : '当日未产生入选名单'),
        metric('符合当前条件',number(count)+' 只',(market?'当日主板行情 ':'主板策略信号 ')+number(raw.length)+' 只'),
        metric('待验证',number(open)+' 只','含待开盘及持有中'),metric(market?'未成交 / 退出受限':unavailable?'未成交 / 待核验':'未成交',market || unavailable?number(missed)+' / '+number(unavailable):number(missed)+' 只','从命中率分母剔除'));
      const dates=mode==='follow' ? calendar?.followDateStats : calendar?.signalDateStats?.[id];
      const settled=count>0 && closed.length>0 && closed.length+missed===count;
      const mean=settled?closed.reduce((sum,r)=>sum+r.netReturn,0)/closed.length:null;
      const decision=settled ? '当前筛选的日期判定为'+(mean>0?'命中':'未命中')+'，已平仓股票等权平均净收益 '+pct(mean,true)+'。' : unavailable ? '部分股票缺行情或在规定时点无法成交，本日整组命中情况待核验。' : open ? '当前筛选的日期判定待结算。' : '';
      ui.cohort.textContent = !market && dates ? (mode==='follow'?'2022–2025 年按每日盘面切换策略的主板日期命中率 ':'2022–2025 年固定策略「'+method(id).name+'」的主板日期命中率 ')+pct(dates.rate)+'（'+number(dates.hitDays)+' / '+number(dates.settledDays)+' 个已结算信号日）。按原模拟成交记录保留主板股票，逐日计算已平仓股票等权平均净收益；严格大于零记为命中。' : '';
      ui.cohort.textContent = decision + ui.cohort.textContent;
      const labels=['股票 / 代码','交易所','收盘价（元）','当日涨跌',market?'量比（倍）':method(id).factor,'模拟状态','扣费净收益','模拟进入日','模拟退出日'];
      tableHead.replaceChildren(...labels.map(l=>el('th',l)));
      page=Math.min(page,Math.max(0,Math.ceil(count/pageSize)-1));
      const from=page*pageSize, to=Math.min(from+pageSize,count);
      const fragment=document.createDocumentFragment();
      for (const r of subset.slice(from,to)) {
        const row=el('tr'), stock=el('td',null,'stock');
        stock.append(el('span',r.name || '—'),el('small',String(r.code)));
        stock.append(researchCandles.button(r.code,r.name||r.code,chosenDate,!market,r.buyDate,r.sellDate)); row.append(stock);
        const state=el('td',!market && r.status==='unavailable'?'待核验':stateNames[r.status] || '状态待核对');
        if (r.reason) {state.append(el('small',r.reason,'tape-reason'));}
        row.append(el('td',exchange(String(r.code))),el('td',number(r.close,2)),el('td',pct(r.change,true),colorClass(r.change)),
          el('td',number(market?r.volumeRatio:r.score,2)),state,el('td',r.status==='closed'?pct(r.netReturn,true):'—',r.status==='closed'?colorClass(r.netReturn):''),el('td',r.buyDate || '—'),el('td',r.sellDate || '—'));
        fragment.append(row);
      }
      body.replaceChildren(fragment);
      if (!count) {const cell=body.insertRow().insertCell();cell.colSpan=labels.length;cell.className='empty';
        const activeFilters=[q?'名称或代码':null,rel!=='all'?'相对指数':null,!market && ui.direction.value!=='all'?'涨跌方向':null,eligible?'预算名额':null].filter(Boolean);
        cell.textContent=rel!=='all' && !Number.isFinite(index)?'当日缺沪深 300 涨跌，无法比较相对强弱。':raw.length && !market?'策略原始名单有 '+number(raw.length)+' 只，当前'+(activeFilters.join('、') || '附加条件')+'筛选后剩余 0 只。':raw.length?'当前条件没有匹配的股票。':market?'该日暂无可用逐股行情。':'当日无符合此策略的股票。';}
      ui.rowCount.textContent=count?'显示 '+number(from+1)+'–'+number(to)+' 只，共 '+number(count)+' 只':'共 0 只';
      ui.pagePrev.disabled=page===0; ui.pageNext.disabled=to>=count;
    }
    async function fetchTape() {
      if (!snapshot || tape || loadingTape || mode!=='market') return;
      const current=ticket;
      loadingTape=true; tapeError='';
      try {
        const data=await get('/api/all/tape?date='+encodeURIComponent(chosenDate));
        if (current!==ticket || stopped) return;
        if (!Array.isArray(data.rows) || data.date!==chosenDate) throw Error('行情日期或数据格式异常');
        tape=data;
      } catch(e) {if (current===ticket) tapeError=e.message;}
      finally {if (current===ticket && !stopped) {loadingTape=false; results();}}
    }
    async function selectDate(value, remember=true) {
      if (!calendar || !value) return;
      const current=++ticket;
      const url=new URL(location.href);
      if (remember || url.searchParams.has('date')) {
        url.searchParams.set('date',value);
        history.replaceState(history.state,'',url);
      }
      chosenDate=value; ui.date.value=value; followLatest=value===calendar.latest;
      window.dispatchEvent(new CustomEvent('all-daily-date',{detail:{date:value}}));
      header(); neighbors(); snapshot=null; tape=null; tapeError=''; loadingTape=false; page=0;
      ui.kind.textContent=''; ui.day.hidden=true; paper.hidden=true; ui.budget.value='all';
      if (!calendar.dates.includes(value)) {
        const day=new Date(value+'T12:00:00Z').getUTCDay();
        message(value+' '+(day===0 || day===6 ? '为周末，暂无交易日名单。' : '暂无可查行情或选股留档。')+'可用前后按钮跳到有记录的交易日。'); return;
      }
      message('正在读取 '+value+' 的收盘盘面…');
      try {
        const data=await get('/api/all/session?date='+encodeURIComponent(value));
        if (current!==ticket || stopped) return;
        if (data.date!==value || !data.strategies) throw Error('信号日期或数据格式异常');
        snapshot=data; ui.kind.textContent=sourceNames[data.kind] || ''; message('');
        ui.day.hidden=false; marketView(); settings(); results(); fetchTape();
        paper.hidden=data.kind!=='forward' || value!==calendar.latest;
        if (!paper.hidden) paperRefresh?.();
      } catch(e) {if (current===ticket && !stopped) message(value+' 的收盘记录读取失败，'+e.message+'。可重新选择日期或读取最新收盘记录。');}
    }
    async function calendarCheck(rescan=false) {
      clearTimeout(timer);
      const checkTicket=++calendarTicket;
      if (stopped) return;
      let wait=60000;
      if (rescan) ui.refresh.disabled=true;
      try {
        const [sessions,status]=await Promise.allSettled([
          get('/api/all/sessions'), get('/api/all/daily/status')
        ]);
        if (stopped || checkTicket!==calendarTicket) return;
        const st=status.status==='fulfilled'?status.value:{};
        ui.refresh.disabled=st.state==='running';
        if (ui.refresh.disabled) {wait=3500;ui.progress.textContent=(st.stage || '正在扫描收盘行情')+(st.total?' '+st.done+' / '+st.total:'');}
        else ui.progress.textContent=st.state==='error'?'最新收盘扫描失败，已保存日期仍可查。'+(st.error||''):'';
        if (sessions.status!=='fulfilled') throw sessions.reason;
        calendar=sessions.value;
        if(calendar?.dates?.length){ui.date.min=calendar.dates[0];ui.date.max=calendar.dates.at(-1);}
        if (!Array.isArray(calendar.dates) || !calendar.dates.length) {message('目前暂无可查交易日。');return;}
        const days=calendar.dates;
        ui.range.textContent=days[0]+' 至 '+calendar.latest+' · '+number(days.length)+' 个可查交易日';
        window.allLiveEnd=calendar.latest; neighbors();
        if (!chosenDate) await selectDate(requestedDate || calendar.latest,false);
        else if ((followLatest && chosenDate!==calendar.latest) || (rescan && (snapshot?.kind==='forward' || !snapshot || tapeError))) await selectDate(followLatest?calendar.latest:chosenDate,false);
      } catch(e) {ui.refresh.disabled=false;ui.progress.textContent='可查日期读取失败，'+e.message+'。';}
      finally {if (!stopped && checkTicket===calendarTicket) timer=setTimeout(calendarCheck,wait);}
    }
    for (const b of modes) b.onclick=()=>{
      relativeByMode[mode]=ui.relative.value; mode=b.value; rememberStrategy(); ui.relative.value=relativeByMode[mode]; ui.budget.value='all'; page=0;
      settings(); results(); fetchTape();
    };
    ui.relative.value=relativeByMode.market;
    for (const control of [ui.min,ui.max,ui.volume,ui.direction,ui.relative,ui.budget,ui.sort,ui.search]) control.oninput=()=>{page=0;results();};
    ui.pagePrev.onclick=()=>{if(page){page--;results();}};
    ui.pageNext.onclick=()=>{page++;results();};
    ui.date.onchange=()=>{if(ui.date.value)selectDate(ui.date.value);};
    ui.refresh.onclick=()=>calendarCheck(true);
    active={container,header,dispose(){stopped=true;ticket++;clearTimeout(timer);}};
    header(); calendarCheck();
  }
  return {mount};
})();
