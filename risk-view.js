(() => {
  'use strict';
  const section = document.getElementById('riskResearch');
  const period = document.getElementById('riskResearchPeriod');
  const body = document.getElementById('riskResearchBody');
  let retryTimer;
  const percent = (v, signed = false) => Number.isFinite(v)
    ? (signed && v > 0 ? '+' : '') + (v * 100).toFixed(2) + '%' : '—';
  const count = v => Number.isFinite(v) ? v.toLocaleString('zh-CN') : '—';

  function el(tag, text, className) {
    const result = document.createElement(tag);
    if (text != null) result.textContent = text;
    if (className) result.className = className;
    return result;
  }

  function table(headings, rows) {
    const wrap = el('div', null, 'table-wrap');
    const t = document.createElement('table');
    const row = t.createTHead().insertRow();
    for (const name of headings) {
      const th = el('th', name); th.scope = 'col'; row.append(th);
    }
    const tb = t.createTBody();
    for (const cells of rows) {
      const tr = tb.insertRow();
      for (const value of cells) tr.insertCell().textContent = value;
    }
    wrap.append(t);
    return wrap;
  }

  function link(label, href, filename) {
    const a = el('a', label);
    a.href = pagesFile(href); a.download = filename;
    return a;
  }

  function note(value, parent) {
    for (const line of Array.isArray(value) ? value : [value]) {
      if (typeof line === 'string' && line.trim()) parent.append(el('p', line));
    }
  }

  function metric(label, result, reference, signed = false) {
    const cell = el('article');
    cell.append(el('span', label), el('b', percent(result, signed)),
                el('small', '同期基线 ' + percent(reference, signed)));
    return cell;
  }

  function curvePanel(holdout) {
    const details=el('details',null,'risk-details');
    details.append(el('summary','查看五年收盘净值曲线'));
    const series=[
      [holdout.result,'#6745ab','获选策略'],[holdout.base,'#377c72','跳空回补'],
      [holdout.benchmark,'#8c95a6','沪深 300']
    ].filter(([s])=>s?.curve?.length>1);
    if(!series.length)return details;
    const values=series.flatMap(([s])=>s.curve.map(d=>d.equity));
    const lo=Math.floor(Math.min(...values)*5)/5,hi=Math.ceil(Math.max(...values)*5)/5;
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 760 180');
    svg.setAttribute('role','img');
    svg.setAttribute('aria-label','获选策略、同期跳空回补及沪深300每日收盘净值');
    svg.style.width='100%';
    function shape(tag,attrs,content) {
      const item=document.createElementNS(svg.namespaceURI,tag);
      for(const [key,value] of Object.entries(attrs))item.setAttribute(key,value);
      if(content!==undefined)item.textContent=content;
      svg.append(item);
    }
    const x=(i,n)=>45+700*i/(n-1), y=v=>150-138*(v-lo)/(hi-lo||1);
    for(let j=0;j<=4;j++){
      const value=lo+(hi-lo)*j/4;
      shape('line',{x1:45,x2:745,y1:y(value),y2:y(value),stroke:'#e4e5ec'});
      shape('text',{x:36,y:y(value)+4,'text-anchor':'end',fill:'#555','font-size':12},value.toFixed(2));
    }
    const legend=el('p',null,'caption');
    for(const [s,stroke,name] of series){
      const c=s.curve, path=c.map((p,i)=>(i?'L':'M')+x(i,c.length).toFixed(2)+' '+y(p.equity).toFixed(2)).join(' ');
      shape('path',{d:path,stroke,fill:'none','stroke-width':2});
      const label=el('b','━ '+name+'　');label.style.color=stroke;legend.append(label);
    }
    const c=series[0][0].curve;
    for(const year of new Set(c.map(p=>p.date.slice(0,4)))){
      const i=c.findIndex(p=>p.date.startsWith(year));shape('text',{x:x(i,c.length),y:174,fill:'#555','font-size':12},year);
    }
    details.append(legend,svg);return details;
  }

  function render(data) {
    const {primary, holdout, development} = data;
    const {result, base, benchmark} = holdout;
    period.textContent = holdout.start + ' 至 ' + holdout.end + ' · ' +
      count(result.curve.length) + ' 个交易日 · 全区间连续估值';
    if (holdout.coverage) period.append(' · 期间有 ' + count(holdout.coverage.symbols) + ' 只股票具备有效日线');
    body.replaceChildren();
    const header = el('div', null, 'risk-rule-head');
    const status = el('strong', data.pass ? '通过预设门槛' : '未通过预设门槛',
                      'risk-verdict ' + (data.pass ? 'met' : 'miss'));
    header.append(el('h3', primary.name + ' · ' + primary.gateName), status);
    const stats = el('div', null, 'all-metrics risk-metrics');
    stats.append(metric('扣费后胜率', result.win, base.win),
                 metric('五年组合净收益', result.net, base.net, true),
                 metric('最大回撤', result.drawdown, base.drawdown));
    const totals = el('p', '盈利 ' + count(result.wins) + ' 笔 / 已平仓 ' + count(result.count) +
      ' 笔，来自 ' + count(result.closedSignalDays) + ' 个信号日，平均仓位 ' + percent(result.meanExposure) +
      '。同期基线为' + base.name + '，盈利 ' + count(base.wins) + ' 笔 / 已平仓 ' +
      count(base.count) + ' 笔。', 'caption risk-report-line');
    if (benchmark) totals.append('沪深 300 同期收益 ' + percent(benchmark.net, true) +
      '，最大回撤 ' + percent(benchmark.drawdown) + '。');
    body.append(header, stats, totals);
    if (data.correction?.originalHoldoutOpened) {
      body.append(el('p','价格边界修正后在同一五年行情复算，初版验收结果已被读取。选股价格范围与开发期排序规则保持一致。','risk-correction'));
    }

    body.append(curvePanel(holdout));
    const years = el('details', null, 'risk-details');
    years.open = true;
    years.append(el('summary', '逐年胜率、净收益与回撤'));
    const baseByYear = new Map(base.annual.map(y => [String(y.year), y]));
    const yearRows = result.annual.map(y => {
      const baseline = baseByYear.get(String(y.year));
      return [y.year, percent(y.count ? y.wins / y.count : null), percent(y.net, true),
              percent(y.drawdown), count(y.wins) + ' / ' + count(y.count),
              percent(baseline?.net, true)];
    });
    years.append(table(['年份','策略胜率','策略净收益','年内最大回撤','盈利 / 已平仓','同期基线净收益'], yearRows));
    years.append(el('p','胜率按平仓年份归属。年收益从上年末净值起算，年内最大回撤按当年收盘净值计算。','caption'));
    body.append(years);

    const details = el('details', null, 'risk-details risk-method');
    details.append(el('summary', '选股规则、开发过程与回测口径'));
    note(primary.rule, details);
    note(primary.gateRule, details);
    note('退出方式为' + primary.exitName + '。每日收盘筛选，下一交易日开盘模拟建仓，每日新增预算为前收盘净值的 10%，在全部命中股中均分。双边成本合计 ' +
         data.costBps + ' 个基点。实行 T+1，限价止盈要求行情严格穿过限价一档。', details);
    note('在下列三个开发区间比较 ' + count(development.trials) + ' 组规则，依次按达标区间数、最差区间年化收益、合计胜率选定一种组合。', details);
    note(data.method, details);
    const devRows = development.periods.map(p => [p.start + ' 至 ' + p.end,
      percent(p.result.win), percent(p.result.net, true), percent(p.result.drawdown), count(p.result.count)]);
    details.append(table(['开发区间','胜率','组合净收益','最大回撤','已平仓'], devRows));
    note(data.criteria || '联合门槛要求扣费胜率超过 60% 且高于同期基线，组合收益为正且超过基线，最大回撤幅度不超过 15% 且不深于基线。同时须有至少 100 笔已平仓，分布在至少 20 个不同的信号日。', details);
    note(data.limitations || '五年验证行情早于三个开发区间，检验规则在更早市场中的表现。日线无法还原订单队列与逐笔顺序。模拟采用可分割份额和比例费用，实盘整手、最低佣金和市场冲击会影响结果。', details);
    note(data.correction?.note, details);
    if (data.tradesSha256 === 'b2618e6cdb16f1d5b3866cb5ed56f9cde6e1a323e3d29114fd6ee935f719ad68') {
      note('独立复价核对了全部 43,972 笔开仓和平仓。41,581 笔限价止盈均至少越过限价一个原始报价档，其中 1,070 笔恰好越过一档。额外 0.00000001 复权价格缓冲有 4 笔处于浮点与精确十进制的比较边界，原始报价均已越过限价。', details);
      const sampled = el('p','抽取 2008、2010、2012 年各一笔模拟建仓，将两家行情源的当日未复权开、高、低、收逐项核对，12 个价格均精确到分。');
      const evidence = el('a','查看原始报价对照');evidence.href=pagesFile('/api/all/crosscheck');
      evidence.target='_blank';evidence.rel='noopener';sampled.append(' ',evidence);details.append(sampled);
    }
    if (holdout.coverage) {
      let coverage = '测试期单日有行情 ' + count(holdout.coverage.min) + ' 至 ' + count(holdout.coverage.max) + ' 只。';
      if (holdout.end < '2021-11-15') coverage += '当时北交所尚未开市。';
      const quality = data.source?.coverageMeta;
      if (quality?.stStart && !quality.stHistory) coverage += '逐日 ST 标记从 ' + quality.stStart + ' 开始提供，更早的涨跌停采用板块默认比例估算。';
      note(coverage, details);
    }
    if(development.ranking?.length){
      const trials=el('details',null,'risk-details');
      trials.append(el('summary','查看全部 '+development.ranking.length+' 个开发组合'));
      const rows=development.ranking.flatMap(trial=>trial.periods.map(p=>[
        trial.candidate.name,trial.candidate.gateName,trial.candidate.exitName,
        p.start.slice(0,4)+'–'+p.end.slice(0,4),percent(p.result.win),
        percent(p.result.net,true),percent(p.result.drawdown),count(p.result.count),p.pass?'通过':'未通过'
      ]));
      trials.append(table(['入场','市场过滤','退出','开发年份','胜率','净收益','最大回撤','平仓笔数','开发门槛'],rows));
      details.append(trials);
    }
    body.append(details);
    const downloads = el('div', null, 'risk-downloads');
    downloads.append(link('下载五年逐笔成交 CSV', '/api/all/risk-trades.csv', '第二轮五年独立验证_模拟平仓明细.csv'),
                     link('下载完整实测报告', '/api/all/risk-report', '第二轮五年独立验证.json'));
    body.append(downloads);
    if (data.pass) {
      window.riskWinner = {id: primary.id, name: primary.name};
      window.dispatchEvent(new Event('risk-ready'));
    }
  }

  async function load() {
    clearTimeout(retryTimer);
    try {
      const response = await pagesFetch('/api/all/risk-report', {cache: 'no-store'});
      if (!response.ok) throw Error(String(response.status));
      render(await response.json());
    } catch (error) {
      period.textContent = '五年独立报告暂未就绪。';
      const retry = el('button', '重新读取', 'pill');
      retry.addEventListener('click', load, {once:true}); body.replaceChildren(retry);
      if (error.message === '503' || error.message === '404') retryTimer = setTimeout(load, 30000);
    }
  }
  let started=false;
  function loadVisible() {
    if (section && !started && selectedView==='overview') {started=true;load();}
  }
  window.addEventListener('research-view',loadVisible);loadVisible();
})();
