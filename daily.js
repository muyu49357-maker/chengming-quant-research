'use strict';
window.DailyScreen = (() => {
  const stateByPanel = new WeakMap();

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== null && text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  const executionLabels = {
    opened: '已模拟建仓',
    pending: '待下一交易日开盘',
    cashBlocked: '可用现金不足',
    openBlocked: '开盘涨停，跳过',
    noQuote: '次日缺行情，跳过'
  };

  function format(number, suffix = '', signed = false) {
    return Number.isFinite(number)
      ? (signed && number > 0 ? '+' : '') + number.toFixed(2) + suffix
      : '—';
  }

  function fullMarketPanel() {
    const section = element('section', null, 'full-scan');
    const header = element('div', null, 'card-head');
    const heading = element('div');
    heading.append(element('h2', '主板放量扫描'), element('p', '沪深主板 · 收盘后运行放量近高（限涨幅）策略'));
    const run = element('button', '读取最新扫描结果', 'scan-button');
    header.append(heading, run);
    const progress = element('p', '', 'caption');
    progress.setAttribute('role', 'status');
    const results = element('div', null, 'table-wrap');
    section.append(header, progress, results);
    let timer, lastDate;
    async function check(start) {
      clearTimeout(timer);
      if (start) run.disabled = true;
      try {
        const response = await pagesFetch('/api/full/status', {cache:'no-store'});
        if (!response.ok) throw Error('HTTP ' + response.status);
        const info = await response.json();
        const r = info.result;
        const picks = r ? r.stocks.filter(Quant.isMainBoard) : [];
        run.disabled = info.state === 'running';
        let message = '';
        if (info.state === 'running') {
          message = (info.stage || '正在扫描') + (info.total ? ' ' + info.done + ' / ' + info.total : '') + '。';
        } else if (info.state === 'error') message = '更新失败：' + info.error + '。';
        progress.textContent = message + (r ? r.date + ' 收盘 · '+(r.stockUniverse==='mainboard'?'主板':'归档原股票池')+'名录 ' + r.universe + ' 只，可计算 ' + r.covered + ' 只。主板限涨幅名单 ' + picks.length + ' 只。' : '等待最新扫描结果，稍后可重新读取。');
        timer = setTimeout(() => check(false), info.state === 'running' ? 3000 : 60000);
        if (r && r.date !== lastDate) {
          lastDate = r.date;
          results.replaceChildren();
          if (!picks.length) {
            results.append(element('p', '当日主板名单无符合条件的信号。', 'empty'));
            return;
          }
          const table = element('table');
          const tr = table.createTHead().insertRow();
          for (const title of ['股票 / 代码', '收盘价（元）','当日涨跌','成交量比','距 30 日高点','振幅']) tr.append(element('th',title));
          const body = table.createTBody();
          for (const s of picks) {
            const row = body.insertRow();
            const stock = row.insertCell();
            stock.className = 'stock';
            stock.append(element('span',s.name),element('small',s.code));
            for (const v of [format(s.price),format(s.change,'%',true),format(s.volumeRatio,' ×'),format(s.highDistance,'%'),format(s.amplitude,'%')]) row.insertCell().textContent = v;
          }
          results.append(table);
        }
      } catch (err) {
        run.disabled = false;
        progress.textContent = '暂时无法读取全市场扫描状态。' + err.message;
        timer = setTimeout(() => check(false), 60000);
      }
    }
    run.onclick = () => check(true);
    check(false);
    return section;
  }

  function mount(container, report, meta = {}) {
    const dates = report.dates;
    if (!dates.length) {
      container.replaceChildren(element('p', '当前区间尚无可筛选的交易日。', 'empty'));
      stateByPanel.delete(container);
      return;
    }
    const state = stateByPanel.get(container) || { strategy: 'breakout', date: null, query: '' };
    stateByPanel.set(container, state);
    if (meta.strategyId && report.strategies.some(s => s.id === meta.strategyId)) {
      state.strategy = meta.strategyId;
      state.date = null;
      state.query = '';
    }
    if (state.date && !dates.includes(state.date)) state.date = null;
    if (!report.strategies.some(s => s.id === state.strategy)) state.strategy = report.strategies[0].id;

    const heading = element('div', null, 'card-head daily-heading');
    const intro = element('div');
    intro.append(element('h2', '每日收盘信号'));
    const dateStats = element('p');
    intro.append(dateStats);
    const actions = element('div', null, 'tools');
    const dateControl = element('label', null, 'daily-date');
    dateControl.append(element('span', '信号日'));
    const dateSelect = element('select');
    dateSelect.setAttribute('aria-label', '每日选股交易日');
    for (let i = dates.length - 1; i >= 0; i--) {
      dateSelect.append(new Option(dates[i] + (i === dates.length - 1 ? ' · 最新' : ''), dates[i]));
    }
    dateSelect.value = state.date || dates[dates.length - 1];
    dateControl.append(dateSelect);
    actions.append(dateControl);
    heading.append(intro, actions);

    const selectors = element('div', null, 'daily-strategies');
    selectors.setAttribute('role', 'group');
    selectors.setAttribute('aria-label', '每日选股策略');
    const filterRow = element('div', null, 'daily-filter');
    const explanation = element('p');
    const search = element('input');
    search.type = 'search';
    search.placeholder = '搜索名称或代码';
    search.setAttribute('aria-label', '在所选策略候选中搜索');
    search.value = state.query;
    filterRow.append(explanation, search);

    const results = element('div', null, 'table-wrap');
    const table = element('table');
    const head = table.createTHead().insertRow();
    const cells = ['排序', '股票 / 代码', '信号日收盘（元）', '当日涨跌', '排序因子', '次日模拟结果'];
    for (const text of cells) head.append(element('th', text));
    const body = table.createTBody();
    results.append(table);
    const summary = element('p', null, 'daily-execution-summary');
    const footer = element('p', '每日收盘的全部命中股票都进入下一交易日开盘模拟。新仓总预算最多为信号日组合净值的 10%，在当日全部命中股票间等额分配。可用现金、开盘涨停或行情缺失会影响实际建仓，每笔持有 10 个交易日。', 'caption daily-foot');
    if (!state.archive) {
      state.archive = element('details', null, 'daily-archive');
      state.archive.append(element('summary', '放量近高策略 · 主板名单'));
      state.archive.ontoggle = () => {
        if (state.archive.open && !state.fullPanel) {
          state.fullPanel = fullMarketPanel();
          state.archive.append(state.fullPanel);
        }
      };
    }
    container.replaceChildren(heading, selectors, filterRow, summary, results, footer, state.archive);
    function showRows() {
      const day = dateSelect.value;
      const strategy = report.strategies.find(s => s.id === state.strategy);
      const rows = report.daily[day]?.[strategy.id] || [];
      const query = state.query.trim().toLowerCase();
      head.cells[4].textContent = strategy.scoreLabel + (strategy.scoreUnit ? '（' + strategy.scoreUnit + '）' : '');
      explanation.textContent = strategy.rule;
      body.replaceChildren();
      rows.forEach((candidate, index) => {
        if (query && !(candidate.name + ' ' + candidate.code).toLowerCase().includes(query)) return;
        const row = body.insertRow();
        row.insertCell().textContent = String(index + 1);
        const stock = row.insertCell();
        stock.className = 'stock';
        stock.append(element('span', candidate.name), element('small', candidate.code));
        row.insertCell().textContent = format(candidate.close);
        const change = row.insertCell();
        change.className = candidate.change > 0 ? 'pos' : candidate.change < 0 ? 'neg' : '';
        change.textContent = format(candidate.change, '%', true);
        row.insertCell().textContent = format(candidate.score);
        const outcome = row.insertCell();
        outcome.textContent = executionLabels[candidate.execution] || '—';
        outcome.className = candidate.execution === 'opened' ? 'daily-opened' : 'daily-outcome';
      });
      if (!body.rows.length) {
        const empty = body.insertRow().insertCell();
        empty.colSpan = cells.length;
        empty.className = 'empty';
        empty.textContent = rows.length ? '没有与搜索条件匹配的候选股' : '当日没有符合该策略条件的股票';
      }
      const counts = report.results[strategy.id].perDay?.find(item => item.date === day);
      if (counts) {
        const blocked = counts.cashBlocked + counts.openBlocked + counts.noQuote;
        summary.textContent = [
          rows.length + ' 个收盘信号',
          counts.opened + ' 笔建仓',
          blocked + ' 笔未能建仓',
          counts.pending + ' 笔待开盘'
        ].join(' · ');
      } else {
        summary.textContent = rows.length + ' 个收盘信号';
      }
    }

    function showDate() {
      const day = dateSelect.value;
      const count = report.coverage[day];
      const limit = meta.stockCount || meta.universeCount;
      dateStats.textContent = day + ' 收盘 · 固定研究池的主板行情覆盖 ' + count + (limit ? ' / ' + limit : '') + ' 只股票';
      selectors.replaceChildren();
      for (const strategy of report.strategies) {
        const button = element('button', null, 'daily-choice');
        button.type = 'button';
        const n = report.daily[day]?.[strategy.id]?.length || 0;
        button.append(element('span', strategy.name), element('strong', String(n)));
        button.setAttribute('aria-pressed', String(strategy.id === state.strategy));
        button.onclick = () => {
          state.strategy = strategy.id;
          for (const b of selectors.children) b.setAttribute('aria-pressed', String(b === button));
          showRows();
        };
        selectors.append(button);
      }
      showRows();
    }

    dateSelect.onchange = () => {
      state.date = dateSelect.value === dates[dates.length - 1] ? null : dateSelect.value;
      showDate();
    };
    search.oninput = () => { state.query = search.value; showRows(); };
    showDate();
  }
  return { mount };
})();
