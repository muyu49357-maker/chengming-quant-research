'use strict';
(() => {
  const el = id => document.getElementById(id);
  const pane = el('indexStrategy');
  const isVisible = () => !pane.hidden && !el('iexLegacy').hidden;
  const dateInput = el('ixDate');
  const number = (value, digits = 0) => Number.isFinite(value)
    ? value.toLocaleString('zh-CN', {minimumFractionDigits: digits, maximumFractionDigits: digits}) : '—';
  const percent = (value, signed = false) => Number.isFinite(value)
    ? (signed && value > 0 ? '+' : '') + number(value, 2) + '%' : '—';
  const ratio = value => Number.isFinite(value) ? number(value, 2) + ' 倍' : '—';
  const tierName = level => level === 0 ? '未连板' : level === 1 ? '首板' : number(level) + ' 连板';
  const safe = escapeHtml;
  const PAGE_SIZE = 12;
  const moods = ['升温', '中性', '降温', '样本不足'];
  let report, loadingReport, day, selected = '', generation = 0, page = 0;
  const strategyNames = new Map();

  function options(select, entries, selectedValue) {
    select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
    if (entries.some(([value]) => value === selectedValue)) select.value = selectedValue;
  }
  async function read(path) {
    const response = await pagesFetch(path, {cache: 'no-cache'});
    if (!response.ok) throw Error('行情文件暂不可读（HTTP ' + response.status + '）');
    return response.json();
  }
  function message(text, canRetry = false) {
    el('ixStatus').textContent = text;
    el('ixRetry').hidden = !canRetry;
  }
  function metricGrid(pairs) {
    return '<dl class="ix-data">' + pairs.map(([key, value]) =>
      '<div><dt>' + safe(key) + '</dt><dd>' + safe(value) + '</dd></div>').join('') + '</dl>';
  }
  function showMarket() {
    const m = day.market, s = day.sentiment;
    const forwardDays = report.dates.filter(date => date > report.frozenAfter && date <= day.date).length;
    el('ixSampleLabel').textContent = (day.date <= report.frozenAfter ? '历史回放' : '冻结后跟踪') +
      ' · 规则于 ' + report.frozenAfter + ' 收盘后固定。截至所选日，冻结后样本 ' + number(forwardDays) +
      ' 个交易日。出手胜率按已平仓、扣费后的模拟结果计算。';
    el('ixMarket').innerHTML = '<div class="ix-leading"><strong>' + safe(m.indexName) +
      '</strong><span>' + safe(m.regime) + '</span></div>' +
      metricGrid([['收盘点位', number(m.close, 2)], ['当日涨跌', percent(m.change, true)],
        ['近 5 日涨跌', percent(m.return5, true)], ['20 日均线', number(m.ma20, 2)],
        ['主板样本', number(m.coverage) + ' 只']]);
    el('ixMood').innerHTML = '<div class="ix-leading"><strong>' + number(s.score, 1) +
      ' <small class="ix-alias">/ 100 分</small></strong><span>' + safe(s.state) + '</span></div>' +
      (Number.isFinite(s.score) ? '<div class="ix-meter" aria-hidden="true"><span style="width:' +
        Math.max(0, Math.min(100, s.score)) + '%"></span></div>' : '') +
      metricGrid([['上涨占比', percent(s.breadth)], ['收盘涨停 / 跌停', number(s.limitUp) + ' / ' + number(s.limitDown)],
        ['炸板家数', number(s.broken)], ['封板率', percent(s.sealRate)], ['连板晋级率', percent(s.promotionRate)]]);
  }
  function showLadder() {
    const ladder = [...day.ladder].sort((a, b) => b.level - a.level);
    const maximum = Math.max(1, ...ladder.map(item => item.count));
    const note = '<p class="ix-note">' + safe(day.sentiment.quality) + '</p>';
    const html = ladder.filter(item => item.count > 0).map(item =>
      '<details class="ix-tier"><summary><span><b class="ix-rung">' + safe(tierName(item.level)) +
      '</b><span class="ix-bar" aria-hidden="true"><i style="width:' + (100 * item.count / maximum) +
      '%"></i></span><small>' + number(item.count) + ' 只</small></span></summary><ul>' +
      item.stocks.map(stock => '<li data-ix-stock-code="'+safe(stock.code)+'">' + safe(day.themes?.byCode?.[stock.code]?.name || stock.name) + '<span>' + safe(stock.code) + '</span></li>').join('') + '</ul></details>').join('');
    el('ixLadder').innerHTML = note + (html ? '<div class="ix-ladder">' + html + '</div>' : '<p>当日可核对的主板样本没有收盘涨停记录。</p>');
    const observed = new Set([...day.candidates.map(c => c.streak), ...ladder.map(r => r.level)].filter(Number.isFinite));
    const currentTier = el('ixTier').value;
    if (currentTier !== '') observed.add(Number(currentTier));
    options(el('ixTier'), [['', '全部层级'], ...[...observed].sort((a,b) => a-b).map(n => [String(n), tierName(n)])], currentTier);
    const currentMood = el('ixMoodFilter').value;
    options(el('ixMoodFilter'), [['', '全部状态'], ...[...new Set([...moods, day.sentiment.state])].filter(Boolean).map(m => [m, m])], currentMood);
  }
  function listRows() {
    const byCode = new Map();
    if (el('ixList').value === 'ladder') {
      for (const {level, stocks} of day.ladder) for (const stock of stocks) {
        byCode.set(stock.code, {...stock, exchange: stock.code.startsWith('6') ? 'SH' : 'SZ', streak: level, strategies: []});
      }
    }
    for (const stock of day.candidates) {
      if (el('ixList').value === 'ladder' && !byCode.has(stock.code)) continue;
      const row = byCode.get(stock.code) || {...stock, strategies: []};
      row.change = stock.change;
      row.volumeRatio = stock.volumeRatio;
      if (!row.strategies.includes(stock.strategy)) row.strategies.push(stock.strategy);
      byCode.set(stock.code, row);
    }
    return [...byCode.values()];
  }
  function tradeHistory(stock, id) {
    if (el('ixCohort').value === 'strategy') return day.history[id];
    const tier = stock.streak >= 3 ? '3+' : String(stock.streak);
    return day.setupHistory?.[id]?.[tier];
  }
  function winSummary(h) {
    if (!h) return '暂无可用样本';
    if (!h.closed) return '0 笔已平仓';
    return percent(h.winRate) + '（' + number(h.wins) + ' 盈 / ' + number(h.closed) + ' 笔）';
  }
  function showCandidates() {
    if (!day) return;
    const strategy = el('ixStrategy').value, exchange = el('ixExchange').value, tier = el('ixTier').value;
    const mood = el('ixMoodFilter').value, query = el('ixQuery').value.trim().toLowerCase();
    const winInput = el('ixMinWin'), payoffInput = el('ixMinPayoff');
    const closedInput = el('ixMinClosed');
    const valid = winInput.validity.valid && payoffInput.validity.valid && closedInput.validity.valid;
    const minClosed = closedInput.value === '' ? null : closedInput.valueAsNumber;
    const minWin = winInput.value === '' ? null : winInput.valueAsNumber;
    const minPayoff = payoffInput.value === '' ? null : payoffInput.valueAsNumber;
    const restrict = Boolean(strategy || minWin !== null || minPayoff !== null || minClosed !== null);
    const all = listRows();
    const filtered = valid && (!mood || day.sentiment.state === mood) ? all.flatMap(stock => {
      if ((exchange && stock.exchange !== exchange) || (tier !== '' && Number(tier) !== stock.streak) ||
          (query && !(stock.code + ' ' + stock.name).toLowerCase().includes(query))) return [];
      const matching = stock.strategies.filter(id => {
        const h = tradeHistory(stock, id);
        return (!strategy || strategy === id) &&
          (minClosed === null || (Number.isFinite(h?.closed) && h.closed >= minClosed)) &&
          (minWin === null || (Number.isFinite(h?.winRate) && h.winRate >= minWin)) &&
          (minPayoff === null || (Number.isFinite(h?.payoff) && h.payoff >= minPayoff));
      });
      return !restrict || matching.length ? [{...stock, strategies: matching}] : [];
    }) : [];
    filtered.sort((a,b) => b.streak - a.streak || a.code.localeCompare(b.code));
    const cohort = el('ixCohort').value === 'strategy'
      ? '全策略口径，按每种策略的全部已平仓交易统计。'
      : '同情绪、同梯队口径。按相同策略、信号日情绪及封板层级统计，三连板及以上合并。';
    el('ixCount').textContent = !valid ? '胜率须在 0 至 100 之间，盈亏比须为非负数，样本数须为非负整数。'
      : mood && mood !== day.sentiment.state ? '当日情绪为「' + day.sentiment.state + '」，与所选情绪不符。'
      : (el('ixList').value === 'ladder' ? '连板观察' : '策略入选') + '共 ' + number(all.length) +
        ' 只，筛选后 ' + number(filtered.length) + ' 只。' + cohort + '累计到所选日收盘。';
    const pages = Math.ceil(filtered.length / PAGE_SIZE);
    page = Math.max(0, Math.min(page, pages - 1));
    const paint = (items, callback) => items.length ? items.map(callback).join('<br>') : '—';
    const visible = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    const excess = stock => Number.isFinite(stock.change) && Number.isFinite(day.market.change)
      ? (stock.change > day.market.change ? '+' : '') + number(stock.change - day.market.change, 2) : '—';
    const empty = valid ? '当前条件下没有匹配的股票。' : '请检查筛选数值。';
    el('ixSmallStocks').innerHTML = visible.map(stock => {
      const details = stock.strategies.map(id => {
        const h = tradeHistory(stock, id);
        return '<p><b>' + safe(strategyNames.get(id) || id) + '</b>　胜率 ' + winSummary(h) +
          '，盈亏比 ' + ratio(h?.payoff) + '</p>';
      }).join('');
      return '<article><div class="ix-stat-head"><strong>' + safe(stock.name) + ' <small>' +
        safe(stock.code) + '</small></strong><b>' + safe(tierName(stock.streak)) + '</b></div><p>' +
        (stock.exchange === 'SH' ? '沪市主板' : '深市主板') + ' · 当日 ' + percent(stock.change, true) +
        ' · 较指数 ' + excess(stock) + ' 个百分点</p>' + (details || '<p>当日连板观察股，未入选所列策略。</p>') + researchCandles.markup(stock.code,stock.name,day.date,stock.strategies.length>0) + '</article>';
    }).join('') || '<p class="ix-note">' + empty + '</p>';
    el('ixStocks').innerHTML = visible.map(stock =>
      '<tr><td><b>' + safe(stock.name) + '</b><small>' + safe(stock.code) + ' · ' + (stock.exchange === 'SH' ? '沪市主板' : '深市主板') +
      '</small>'+researchCandles.markup(stock.code,stock.name,day.date,stock.strategies.length>0)+'</td><td>' + percent(stock.change, true) + '</td><td>' + excess(stock) + '</td><td>' +
      number(stock.volumeRatio, 2) + '</td><td>' + safe(tierName(stock.streak)) + '</td><td>' +
      paint(stock.strategies, id => safe(strategyNames.get(id) || id)) + '</td><td>' +
      paint(stock.strategies, id => winSummary(tradeHistory(stock, id))) +
      '</td><td>' + paint(stock.strategies, id => ratio(tradeHistory(stock, id)?.payoff)) + '</td></tr>').join('') ||
      '<tr><td colspan="8" class="empty">' + empty + '</td></tr>';
    el('ixPaging').hidden = pages <= 1;
    el('ixPage').textContent = '第 ' + (page + 1) + ' / ' + pages + ' 页';
    el('ixPrev').disabled = page === 0;
    el('ixNext').disabled = page + 1 >= pages;
  }

  function statsTable(metrics, showActive) {
    const cards = [];
    const rows = report.strategies.map(strategy => {
      const h = metrics[strategy.id];
      if (!h) {
        cards.push('<article><strong>' + safe(strategy.name) + '</strong><p>暂无可核对的样本。</p></article>');
        return '<tr><td>' + safe(strategy.name) + '</td><td colspan="6">暂无可核对的样本</td></tr>';
      }
      const diagnostic = '未成交 ' + number(h.unfilled) + '，待结 ' + number(h.pending) + '，待核对 ' + number(h.unresolved);
      const state = showActive ? (day.active[strategy.id] ? '当日环境允许出手' : '当日环境未触发') : '';
      cards.push('<article><div class="ix-stat-head"><strong>' + safe(strategy.name) + '</strong><small>' + state +
        '</small></div>' + metricGrid([['出手胜率', percent(h.winRate)], ['盈亏比', ratio(h.payoff)],
          ['日期命中率', percent(h.dateHitRate)]]) + '<p>' + number(h.wins) + ' 盈 / ' + number(h.closed) +
        ' 笔已平仓，' + number(h.hitDays) + ' 命中 / ' + number(h.settledDays) + ' 个日期。</p><details><summary>样本与幅度</summary><p>累计 ' +
        number(h.signals) + ' 个信号。' + diagnostic + '。平均盈利 ' + percent(h.avgWin) + '，平均亏损幅度 ' +
        percent(h.avgLoss) + '，单笔平均净收益 ' + percent(h.avgNet, true) + '。</p></details></article>');
      return '<tr><td><b>' + safe(strategy.name) + '</b>' +
        (showActive ? '<small>' + (day.active[strategy.id] ? '当日环境允许出手' : '当日环境未触发') + '</small>' : '') +
        '</td><td>' + percent(h.winRate) + '<small>' + number(h.wins) + ' 盈 / ' + number(h.closed) + ' 已平仓</small></td><td>' + ratio(h.payoff) +
        '</td><td>' + percent(h.avgWin) + ' / ' + percent(h.avgLoss) + '</td><td>' + percent(h.avgNet, true) +
        '</td><td>' + percent(h.dateHitRate) + '<small>' + number(h.hitDays) + ' 命中 / ' + number(h.settledDays) +
        ' 日期</small></td><td>' + number(h.signals) + '<small>' + diagnostic + '</small></td></tr>';
    }).join('');
    return '<div class="ix-small-stats">' + cards.join('') + '</div><div class="table-wrap ix-wide-stats"><table><thead><tr><th>策略</th><th>出手胜率</th><th>盈亏比</th>' +
      '<th>平均盈利 / 平均亏损幅度</th><th>单笔平均净收益</th><th>日期命中率</th><th>累计信号</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function showStats() {
    el('ixStatScope').textContent = '截至 ' + day.date + ' 收盘。下表采用全策略口径，按每种策略的全部信号统计。每只股票可触发多个策略。';
    el('ixStatMethod').textContent = '出手胜率为扣费后盈利笔数除以已平仓笔数。盈亏比为平均盈利幅度除以平均亏损幅度，缺少任一侧样本时显示「—」。';
    const done = report.periods.filter(p => p.end <= day.date);
    el('ixStats').innerHTML = statsTable(day.history, true) +
      '<details class="ix-stages"><summary>分段回测</summary>' +
      (done.length ? '<label>已结束区间<select id="ixPeriod"></select></label><div id="ixPeriodTable"></div>' :
        '<p class="ix-note">截至这个交易日，还没有完整结束的报告区间。</p>') + '</details>';
    if (done.length) {
      const select = el('ixPeriod');
      options(select, done.map(p => [p.id, p.label + ' · ' + p.start + ' 至 ' + p.end]), done[done.length-1].id);
      const draw = () => { el('ixPeriodTable').innerHTML = statsTable(done.find(p => p.id === select.value).stats, false); };
      select.onchange = draw;
      draw();
    }
  }
  function showMethod() {
    const rules = report.strategies.map(s => '<li><b>' + safe(s.name) + '</b>　' + safe(s.rule) + '</li>').join('');
    const sources = report.sources.map(s => /^https?:\/\//.test(s.url) ?
      '<a href="' + safe(s.url) + '" target="_blank" rel="noopener noreferrer">' + safe(s.name) + '</a>' : safe(s.name)).join(' · ');
    el('ixMethod').innerHTML = '<ul>' + rules + '</ul>' + report.method.map(p => '<p>' + safe(p) + '</p>').join('') +
      (sources ? '<p>行情来源　' + sources + '</p>' : '');
  }
  function neighbors() {
    el('ixPrevDate').disabled = !report || !report.dates.some(d => d < selected);
    el('ixNextDate').disabled = !report || !report.dates.some(d => d > selected);
    el('ixLatest').disabled = !report || selected === report.asOf;
  }
  async function choose(value, changeAddress) {
    if (!report || !isVisible()) return;
    const token = ++generation;
    const cached = day?.date === value ? day : null;
    selected = value;
    day = null;
    el('asof').textContent = value || '待选择';
    dateInput.value = value;
    neighbors();
    if (changeAddress) {
      const url = new URL(location.href);
      if (value === report.asOf || !value) url.searchParams.delete('date');
      else url.searchParams.set('date', value);
      history.replaceState(history.state, '', url);
    }
    el('ixContent').hidden = true;
    if (!report.dates.includes(value)) {
      message((value ? value + ' 没有已发布的交易日记录。' : '请选择信号日期。') +
        '可使用相邻交易日按钮查看。');
      return;
    }
    message('正在读取 ' + value + ' 的主板盘面…');
    try {
      const snapshot = cached || await read('/api/index-strategy/days/' + value + '.json');
      if (generation !== token || !isVisible()) return;
      if (snapshot.date !== value) throw Error('交易日期与档案不一致');
      day = snapshot;
      page = 0;
      showMarket();showLadder();showCandidates();showStats();
      el('ixLedgerLink').hidden = value !== report.asOf;
      el('ixContent').hidden = false;
      message('');
      dispatchEvent(new CustomEvent('ix-day-ready', {detail: {date: value, themes: snapshot.themes ?? null}}));
    } catch (error) {
      if (generation === token && isVisible()) message('当日档案读取失败，' + error.message + '。', true);
    }
  }
  async function enter() {
    if (!isVisible()) { generation++; return; }
    try {
      if (!report) {
        if (!loadingReport) loadingReport = read('/api/index-strategy/report.json').finally(() => { loadingReport = null; });
        report = await loadingReport;
        for (const s of report.strategies) strategyNames.set(s.id, s.name);
        options(el('ixStrategy'), [['', '全部策略'], ...strategyNames], '');
        showMethod();
      }
      if (!isVisible()) return;
      dateInput.disabled = false;
      dateInput.min = report.dates[0] || '';
      dateInput.max = report.asOf;
      const wanted = new URL(location.href).searchParams.get('date');
      await choose(wanted || report.asOf, false);
    } catch (error) {
      if (isVisible()) message('策略档案读取失败，' + error.message + '。', true);
    }
  }
  el('ixSeeStocks').onclick = () => el('ixScreen').scrollIntoView({block: 'start'});
  el('ixSeeStats').onclick = () => el('ixPerformance').scrollIntoView({block: 'start'});
  dateInput.onchange = () => choose(dateInput.value, true);
  el('ixPrevDate').onclick = () => choose([...report.dates].reverse().find(d => d < selected), true);
  el('ixNextDate').onclick = () => choose(report.dates.find(d => d > selected), true);
  el('ixLatest').onclick = () => choose(report.asOf, true);
  el('ixRetry').onclick = () => { if (report) choose(selected, false); else enter(); };
  for (const id of ['ixList', 'ixStrategy', 'ixExchange', 'ixTier', 'ixMoodFilter', 'ixQuery', 'ixMinWin', 'ixMinPayoff', 'ixCohort', 'ixMinClosed'])
    el(id).oninput = () => { page = 0; showCandidates(); };
  el('ixPrev').onclick = () => { page--;showCandidates(); };
  el('ixNext').onclick = () => { page++;showCandidates(); };
  addEventListener('research-view', enter);
  addEventListener('ix-workspace-changed', enter);
  enter();
})();
