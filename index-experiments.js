'use strict';
(() => {
  const el = id => document.getElementById(id);
  const root = el('indexStrategy');
  const fmt = (x, digits = 0) => Number.isFinite(x)
    ? x.toLocaleString('zh-CN', {minimumFractionDigits: digits, maximumFractionDigits: digits}) : '—';
  const pct = (x, signed = false) => Number.isFinite(x)
    ? (signed && x > 0 ? '+' : '') + fmt(x, 2) + '%' : '—';
  const ratio = x => Number.isFinite(x) ? fmt(x, 2) + ' 倍' : '—';
  const safe = escapeHtml;
  const phases = new Set(['events', 'emotion', 'annboard', 'diverse', 'heat', 'cycle', 'results', 'signals', 'legacy']);
  let data, reportTask, tab, signal, dateValue, ticket = 0, legacyCalendar, focusThemes = false;

  let cycleRequest;
  function readCycle() {
    if (!cycleRequest) {
      cycleRequest = json('/api/all/emotion-cycle').then(report => {
        if (report.method?.version !== 2 || !report.days || !Array.isArray(report.segments)) {
          throw Error('研究页与情绪周期数据的版本不一致');
        }
        return report;
      }).catch(error => {
        cycleRequest = null;
        throw error;
      });
    }
    return cycleRequest;
  }
  function cycleLink(day, accountAsOf) {
    const a = document.createElement('a');
    a.href = '?researchTab=emotion&emotionDate=' + encodeURIComponent(day) + '#index-strategy';
    a.textContent = '查看 ' + day + ' 的主板情绪阶段';
    readCycle().then(report => {
      const phase = report.days[day];
      if (!phase || report.asOf !== accountAsOf || !phase.phaseStart) return;
      a.textContent = '主板情绪 · ' + phase.state + '第 ' + phase.run + ' 个交易日（' + phase.phaseStart + ' 起）';
    }).catch(() => { /* The direct link remains usable for retries. */ });
    return a;
  }
  window.mainboardCycle = {read:readCycle, link:cycleLink};

  function selectOptions(node, pairs) {
    node.replaceChildren(...pairs.map(([id, label]) => new Option(label, id)));
  }
  async function json(path) {
    const r = await pagesFetch(path, {cache: 'no-cache'});
    if (!r.ok) throw Error('HTTP ' + r.status);
    return r.json();
  }
  function showNav(key, write) {
    if (!phases.has(key)) key = 'emotion';
    tab = key;
    ticket++;
    for (const b of root.querySelectorAll('[data-ix-tab]')) {
      b.setAttribute('aria-pressed', String(b.dataset.ixTab === tab));
      if (b.dataset.ixTab === tab && b.parentElement.scrollWidth > b.parentElement.clientWidth) {
        const track = b.parentElement, edges = track.getBoundingClientRect(), button = b.getBoundingClientRect();
        if (button.left < edges.left) track.scrollLeft += button.left - edges.left - 4;
        if (button.right > edges.right) track.scrollLeft += button.right - edges.right + 4;
      }
    }
    el('iexResults').hidden = tab !== 'results' || !data;
    el('iexForward').hidden = tab !== 'results' || !data;
    el('iexSignals').hidden = tab !== 'signals' || !data;
    el('iexLegacy').hidden = tab !== 'legacy';
    el('emotionView').hidden = tab !== 'emotion';
    el('eventsView').hidden = tab !== 'events';
    el('cycleView').hidden = tab !== 'cycle';
    el('heatView').hidden = tab !== 'heat';
    el('diverseView').hidden = tab !== 'diverse';
    el('annboardView').hidden = tab !== 'annboard';
    el('iexLoading').hidden = tab === 'legacy' || tab === 'cycle' || tab === 'heat' || tab === 'diverse' || ['annboard','events','emotion'].includes(tab) || Boolean(data);
    el('iexRetry').hidden = true;
    if (write) {
      const u = new URL(location.href);
      u.searchParams.set('researchTab', tab);
      if (tab !== 'legacy') u.searchParams.delete('panel');
      history.replaceState(history.state, '', u);
    }
    if (tab !== 'legacy') focusThemes = false;
    if (tab === 'heat' || tab === 'cycle' || tab === 'diverse' || ['annboard','events','emotion'].includes(tab)) {
      el('asofLabel').textContent = '收盘日期';
      el('asof').textContent = '读取中';
      dispatchEvent(new Event(tab+'-enter'));
    } else if (tab === 'legacy') {
      el('asofLabel').textContent = '信号日期';
      dispatchEvent(new Event('ix-workspace-changed'));
    } else {
      el('asofLabel').textContent = tab === 'signals' ? '信号日期' : '最新收盘';
      el('asof').textContent = '读取中';
      load();
    }
  }

  function initialView() {
    if (root.hidden) { ticket++; return; }
    const q = new URL(location.href).searchParams;
    focusThemes = q.get('panel') === 'themes';
    showNav(focusThemes ? 'legacy' : q.get('researchTab') || (q.has('signalDate') ? 'signals' : q.has('date') ? 'legacy' : (q.has('cycleDate') || q.has('nodeDragonDate')) ? 'cycle' : ['heatBatch','heatDate','heatRule','heatStock'].some(k=>q.has(k)) ? 'heat' : ['diverseDate','diversePeriod','diverseRule'].some(k=>q.has(k)) ? 'diverse' : ['annDate','annPeriod','annRule','annPick','annPool'].some(k=>q.has(k)) ? 'annboard' : q.has('eventDate') ? 'events' : 'emotion'), false);
  }
  function passCount(strategy) {
    return data.periods.filter(p => p.stats[strategy.id]?.pass === true).length;
  }
  function renderSummary() {
    const n = data.periods.length;
    const passed = data.strategies.filter(s => n && passCount(s) === n);
    const checks = data.periods.flatMap(p => Object.values(p.stats));
    el('iexVerdict').textContent = '逐段均达标 ' + passed.length + ' / ' + data.strategies.length + ' 种' +
      (passed.length ? '（' + passed.map(s => s.name).join('、') + '）' : '') +
      '。' + checks.length + ' 条分段记录中，' + checks.filter(h => h.pass).length + ' 条同时满足三项门槛。';
    el('iexThreshold').textContent = n + ' 段分别重置资金。单段须同时满足扣费后出手胜率超过 60%、盈亏比至少 1.50 倍、组合扣费收益为正。';
    el('iexEvidence').textContent = data.validationNote || '';
  }
  function diagnostics(h) {
    const inventory = [['原始信号',h.signals],['已建仓',h.filled],['未成交',h.unfilled],['持仓未结',h.open]];
    return inventory.filter(x => Number.isFinite(x[1])).map(([label, n]) => label + ' ' + fmt(n)).join(' · ');
  }
  function mobileResult(s, p, h) {
    const metric = (label, value, sample) => '<div><dt>' + label + '</dt><dd>' +
      value + '</dd>' + (sample ? '<small>' + sample + '</small>' : '') + '</div>';
    return '<article class="iex-card"><div class="iex-card-head"><b>' + safe(s.name) +
      '</b><span class="iex-result ' + (h.pass ? 'met' : '') + '">' + (h.pass ? '本段达标' : '本段未达标') +
      '</span></div><p>' + safe(p.label) + ' · ' + safe(p.start) + ' — ' + safe(p.end) + '</p><dl>' +
      metric('出手胜率',pct(h.winRate),fmt(h.wins)+' 盈 / '+fmt(h.closed)+' 笔已平仓') +
      metric('盈亏比',ratio(h.payoff)) + metric('组合扣费收益',pct(h.netReturn,true)) +
      metric('最大回撤',pct(h.maxDrawdown)) +
      metric('日期命中率',pct(h.dateHitRate),fmt(h.hitDays)+' 命中 / '+fmt(h.settledDays)+' 个日期') +
      metric('收盘信号',fmt(h.signals)+' 笔',h.sampleFlag ? '已平仓不足 30 笔' : '') +
      '</dl><small>' + diagnostics(h) + '</small></article>';
  }
  function resultRow(s, p, h) {
    return '<tr><th scope="row">' + safe(s.name) + '<small>' + safe(p.label) + '</small></th>' +
      '<td>' + pct(h.winRate) + '<small>' + fmt(h.wins) + ' 盈 / ' + fmt(h.closed) + ' 笔已平仓</small></td>' +
      '<td>' + ratio(h.payoff) + '</td><td>' + pct(h.netReturn,true) + '</td><td>' + pct(h.maxDrawdown) + '</td>' +
      '<td>' + pct(h.dateHitRate) + '<small>' + fmt(h.hitDays) + ' 命中 / ' + fmt(h.settledDays) + ' 个日期</small></td>' +
      '<td>' + fmt(h.signals) + '<small>未成交 ' + fmt(h.unfilled) + '</small></td>' +
      '<td><span class="iex-result ' + (h.pass ? 'met' : '') + '">' + (h.pass ? '达标' : '未达标') +
      '</span>' + (h.sampleFlag ? '<small>已平仓不足 30 笔</small>' : '') + '</td></tr>';
  }
  function renderResults() {
    const periodId = el('iexPeriod').value, strat = el('iexStrategy').value, gate = el('iexPass').value;
    const periods = data.periods.filter(p => !periodId || p.id === periodId);
    const rows = [], cards = [];
    for (const s of data.strategies) {
      if ((strat && s.id !== strat) || (gate === 'every' && passCount(s) !== data.periods.length)) continue;
      for (const p of periods) {
        const h = p.stats[s.id];
        if (!h || (gate === 'period' && !h.pass)) continue;
        rows.push(resultRow(s,p,h));
        cards.push(mobileResult(s,p,h));
      }
    }
    el('iexMatches').textContent = (periodId ? periods[0].start + ' 至 ' + periods[0].end + ' · ' : '') +
      '显示 ' + rows.length + ' 条策略分段记录。最大回撤按逐日净值自峰值下跌的幅度展示。';
    el('iexComparison').innerHTML = rows.length ? '<div class="iex-mobile-results">' + cards.join('') +
      '</div><div class="table-wrap iex-desktop-results"><table aria-label="新策略逐段实测"><thead><tr><th>策略 / 区间</th>' +
      '<th>出手胜率</th><th>盈亏比</th><th>扣费收益</th><th>最大回撤</th><th>日期命中率</th><th>信号笔数</th><th>结论</th>' +
      '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>' : '<p class="iex-empty">没有满足这些条件的策略分段记录。</p>';
  }
  function renderRules() {
    const rules = data.strategies.map(s => '<li><b>' + safe(s.name) + '</b>　' + safe(s.rule) +
      (s.exitRule ? ' ' + safe(s.exitRule) : '') + '</li>').join('');
    const sources = (data.sources || []).map(s => /^https?:\/\//.test(s.url)
      ? '<a href="' + safe(s.url) + '" target="_blank" rel="noopener noreferrer">' + safe(s.name) + '</a>'
      : safe(s.name));
    el('iexMethod').innerHTML = '<ul>'+rules+'</ul>' + data.method.map(s=>'<p>'+safe(s)+'</p>').join('') +
      (sources.length ? '<p>行情来源　' + sources.join(' · ') + '</p>' : '');
  }
  function renderForward() {
    const forward = data.forward;
    const missing = Array.isArray(forward?.missingDays) ? forward.missingDays.length : forward?.missingDays;
    const awaiting = Object.values(forward?.stats || {}).reduce((total,h) => total + (h.pending || 0),0);
    const uncertain = forward?.unverifiedDates?.length || 0;
    el('iexForwardScope').textContent = (forward?.days
      ? forward.start + ' 至 ' + forward.end + '，已按收盘时间逐日归档 ' + fmt(forward.days) +
        ' 个交易日。胜率和盈亏比按已模拟平仓样本统计。'
      : '等待第一个收盘信号归档。') +
      (awaiting ? ' 其中 ' + fmt(awaiting) + ' 笔信号待开盘核对。' : '') +
      (missing > 0 ? ' 区间内有 ' + fmt(missing) + ' 个交易日缺少观察记录，缺档日不补记前向信号。' : '') +
      (forward?.quoteIssues?.length || missing > 0 || uncertain
        ? ' 缺报价的持仓沿用最近收盘价估值，估值可能滞后。跨报价缺口的退出单独列示，出手胜率和日期命中只计可核实的结果。' +
          (forward.statsThrough ? '估值统计截至 ' + forward.statsThrough + '。' : '') +
          (uncertain ? ' 有 ' + fmt(uncertain) + ' 个日期含待核实结果。' : '') : '');
    el('iexForwardDownload').hidden = !forward?.days;
    const cards=[], rows=[];
    for (const s of data.strategies) {
      const h=forward?.stats?.[s.id];
      if (!h) continue;
      cards.push('<article class="iex-card"><b>'+safe(s.name)+'</b><dl>' +
        [['信号 / 已平仓',fmt(h.signals)+' / '+fmt(h.closed)],['出手胜率',pct(h.winRate)],
         ['盈亏比',ratio(h.payoff)],['扣费收益',pct(h.netReturn,true)],['最大回撤',pct(h.maxDrawdown)],
         ['日期命中率',pct(h.dateHitRate)]].map(([label,v])=>'<div><dt>'+label+'</dt><dd>'+v+'</dd></div>').join('')+
        '</dl><small>'+fmt(h.wins)+' 笔盈利 · '+fmt(h.hitDays)+' 命中 / '+fmt(h.settledDays)+' 个已结日期</small></article>');
      rows.push('<tr><th scope="row">'+safe(s.name)+'</th><td>'+fmt(h.signals)+' / '+fmt(h.closed)+'</td><td>'+
        pct(h.winRate)+'<small>'+fmt(h.wins)+' 笔盈利</small></td><td>'+ratio(h.payoff)+'</td><td>'+
        pct(h.netReturn,true)+'</td><td>'+pct(h.maxDrawdown)+'</td><td>'+pct(h.dateHitRate)+'<small>'+
        fmt(h.hitDays)+' 命中 / '+fmt(h.settledDays)+' 个日期</small></td></tr>');
    }
    el('iexForwardStats').innerHTML = rows.length ? '<div class="iex-mobile-results">'+cards.join('')+
      '</div><div class="table-wrap iex-desktop-results"><table><thead><tr><th>策略</th><th>信号 / 已平仓</th>'+
      '<th>出手胜率</th><th>盈亏比</th><th>扣费收益</th><th>最大回撤</th><th>日期命中率</th></tr></thead><tbody>'+
      rows.join('')+'</tbody></table></div>' : '';
  }
  function selectDay(value, updateUrl) {
    const token = ++ticket;
    dateValue = value;
    signal = null;
    el('iexDate').value = value;
    el('asof').textContent = value || '待选择';
    el('iexPrev').disabled = !data.dates.some(d => d < value);
    el('iexNext').disabled = !data.dates.some(d => d > value);
    el('iexLatest').disabled = value === data.asOf;
    el('iexDayRetry').hidden = true;
    el('iexThemesLink').hidden = true;
    el('iexDayRows').replaceChildren();
    el('iexDayContext').textContent = '';
    el('iexThemeNote').textContent = '';
    if (updateUrl) {
      const url = new URL(location.href);
      if (!value || value === data.asOf) url.searchParams.delete('signalDate');
      else url.searchParams.set('signalDate',value);
      history.replaceState(history.state, '', url);
    }
    if (!data.dates.includes(value)) {
      el('iexSignalCount').textContent = '该日没有公开信号记录。可选择相邻交易日。';
      return;
    }
    el('iexSignalCount').textContent = '正在读取 ' + value + ' 的收盘信号…';
    json('/api/index-strategy/signals/' + value + '.json').then(record => {
      if (ticket !== token || root.hidden || tab !== 'signals') return;
      if (record.date !== value || !Array.isArray(record.candidates)) throw Error('归档日期或名单不完整');
      signal = record;
      renderSignals();
    }).catch(error => {
      if (ticket !== token || root.hidden || tab !== 'signals') return;
      el('iexSignalCount').textContent = '该日信号暂不可读（' + error.message + '）。';
      el('iexDayRetry').hidden = false;
    });
  }
  function renderSignals() {
    if (!signal) return;
    const strat = el('iexDailyStrategy').value, query = el('iexQuery').value.trim().toLowerCase();
    const names = Object.fromEntries(data.strategies.map(s=>[s.id,s.name]));
    const rows = signal.candidates.filter(r => (!strat || r.strategy === strat) &&
      (!query || (r.code + ' ' + r.name).toLowerCase().includes(query)));
    const period = data.periods.find(p => p.start <= dateValue && dateValue <= p.end);
    const retrospective = signal.observationStatus === 'retrospective' || data.forward?.reconstructedDates?.includes(dateValue);
    const scope = retrospective ? '事后补看，当日未归档，不计入前向成绩' : period ? period.label + ' · 分段检验' :
      data.forward?.start <= dateValue && dateValue <= data.forward?.end ? '冻结后逐日跟踪' : '历史规则回放';
    if (!legacyCalendar) legacyCalendar = json('/api/index-strategy/report.json')
      .then(r => new Set(r.dates)).catch(() => { legacyCalendar = null; return new Set(); });
    const wanted = dateValue;
    legacyCalendar.then(days => {
      if (tab === 'signals' && dateValue === wanted) el('iexThemesLink').hidden = !days.has(wanted);
    });
    const active = Object.entries(signal.active || {}).filter(([,v])=>v).map(([id])=>names[id]||id);
    const market = [];
    if (Number.isFinite(signal.indexChange)) market.push('沪深 300 ' + pct(signal.indexChange,true));
    if (Number.isFinite(signal.mood)) market.push('超短情绪 ' + fmt(signal.mood,1) + ' 分');
    if (Number.isFinite(signal.first)) market.push('首板 ' + fmt(signal.first) + ' 只');
    if (Number.isFinite(signal.multi)) market.push('连板 ' + fmt(signal.multi) + ' 只');
    if (Number.isFinite(signal.top)) market.push('最高 ' + fmt(signal.top) + ' 板');
    el('iexDayContext').textContent = scope + '。' + (market.length ? market.join('，') + '。' : '') + (signal.quality || '');
    el('iexThemeNote').textContent = !signal.themes ? '该日暂无可核验的连板题材归属。' : '';
    el('iexSignalCount').textContent = dateValue + ' 收盘触发 ' + signal.candidates.length + ' 笔信号。当前筛选显示 ' + rows.length +
      ' 笔、' + new Set(rows.map(r=>r.code)).size + ' 只股票。' +
      (active.length ? '当日环境允许 ' + active.join('、') + '。' : '各策略的当日环境条件均未满足。');
    const body = rows.map(r=>'<tr><th scope="row">'+safe(r.name)+'<small>'+safe(r.code)+'</small>'+researchCandles.markup(r.code,r.name,dateValue)+'</th><td>'+
      safe(names[r.strategy])+'<small>策略内第 '+fmt(r.rank)+' 名</small></td><td>'+pct(r.change,true)+'</td><td>'+
      (r.streak ? fmt(r.streak)+' 板' : '未封板')+'</td><td>'+fmt(r.volumeRatio,2)+'</td></tr>').join('');
    const cards = rows.map(r=>'<article class="iex-signal"><div class="iex-card-head"><b>'+safe(r.name)+' · '+safe(r.code)+
      '</b><span>'+pct(r.change,true)+'</span></div><p>'+safe(names[r.strategy])+' · 第 '+fmt(r.rank)+' 名 · '+
      (r.streak ? fmt(r.streak)+' 板' : '未封板')+' · 量比 '+fmt(r.volumeRatio,2)+'</p>'+researchCandles.markup(r.code,r.name,dateValue)+'</article>').join('');
    el('iexDayRows').innerHTML = rows.length ? '<div class="iex-mobile-results">'+cards+'</div><div class="table-wrap iex-desktop-results"><table>'+
      '<thead><tr><th>股票 / 代码</th><th>入选策略 / 排名</th><th>收盘涨跌</th><th>连板层级</th><th>量比</th></tr></thead><tbody>'+
      body+'</tbody></table></div>' : '<p class="iex-empty">'+(signal.candidates.length ? '当前筛选条件没有匹配股票。' : '本日没有模拟入选股票。')+'</p>';
  }
  async function load() {
    const token = ++ticket;
    if (!data) {
      el('iexLoading').textContent = '正在读取冻结规则的分段实测…';
      el('iexLoading').hidden = false;
      el('iexRetry').hidden = true;
    }
    try {
      if (!data) {
        if (!reportTask) reportTask = json('/api/index-strategy/experiments.json').finally(()=>{reportTask=null;});
        const incoming = await reportTask;
        if (token !== ticket || root.hidden || tab === 'legacy') return;
        if (!incoming.periods?.length || !incoming.strategies?.length || !incoming.dates?.length) throw Error('报告缺少分段或交易日');
        data = incoming;
        selectOptions(el('iexPeriod'),[['','全部检验区间'],...data.periods.map(p=>[p.id,p.label+' · '+p.start+' 至 '+p.end])]);
        const rules = [['','全部策略'],...data.strategies.map(s=>[s.id,s.name])];
        selectOptions(el('iexStrategy'),rules);
        selectOptions(el('iexDailyStrategy'),rules);
        el('iexDate').min = data.dates[0];
        el('iexDate').max = data.dates[data.dates.length-1];
        renderSummary();renderRules();renderResults();renderForward();
      }
      if (root.hidden || tab === 'legacy') return;
      el('iexLoading').hidden = true;
      el('iexResults').hidden = tab !== 'results';
      el('iexForward').hidden = tab !== 'results';
      el('iexSignals').hidden = tab !== 'signals';
      if (tab === 'signals') selectDay(new URL(location.href).searchParams.get('signalDate') || data.asOf,false);
      else el('asof').textContent = data.asOf;
    } catch (error) {
      if (token !== ticket || root.hidden || tab === 'legacy') return;
      el('iexLoading').textContent = '策略检验报告暂不可读（' + error.message + '）。';
      el('iexLoading').hidden = false;
      el('iexRetry').hidden = false;
    }
  }
  el('iexDate').onchange = () => selectDay(el('iexDate').value,true);
  el('iexPrev').onclick = () => selectDay([...data.dates].reverse().find(d=>d<dateValue),true);
  el('iexNext').onclick = () => selectDay(data.dates.find(d=>d>dateValue),true);
  el('iexLatest').onclick = () => selectDay(data.asOf,true);
  el('iexDayRetry').onclick = () => selectDay(dateValue,false);
  el('iexSeeForward').onclick = () => el('iexForward').scrollIntoView({block:'start'});
  el('iexThemesLink').onclick = () => {
    const url = new URL(location.href);
    url.searchParams.set('date',dateValue);
    url.searchParams.set('panel','themes');
    history.replaceState(history.state,'',url);
    focusThemes = true;
    showNav('legacy',true);
  };
  addEventListener('cycle-open-date', event => {
    const url = new URL(location.href);
    url.searchParams.set('cycleDate',event.detail.date);
    history.replaceState(history.state,'',url);
    showNav('cycle',true);
    el('cycleView').scrollIntoView({block:'start'});
  });
  addEventListener('cycle-open-ladder', event => {
    const url = new URL(location.href);
    url.searchParams.set('date',event.detail.date);
    url.searchParams.set('panel','themes');
    history.replaceState(history.state,'',url);
    focusThemes = true;
    showNav('legacy',true);
  });
  addEventListener('ix-day-ready', () => {
    if (focusThemes && tab === 'legacy') {
      focusThemes = false;
      requestAnimationFrame(() => el('ixThemes').scrollIntoView({block:'start'}));
    }
  });
  el('iexRetry').onclick = load;
  for (const id of ['iexPeriod','iexStrategy','iexPass']) el(id).onchange = renderResults;
  el('iexDailyStrategy').onchange = renderSignals;
  el('iexQuery').oninput = renderSignals;
  for (const b of root.querySelectorAll('[data-ix-tab]')) b.onclick = () => showNav(b.dataset.ixTab,true);
  addEventListener('research-view',initialView);
  initialView();
})();
