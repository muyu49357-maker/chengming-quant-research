'use strict';
(() => {
  const el = id => document.getElementById(id);
  const visible = () => !el('indexStrategy').hidden && !el('emotionView').hidden;
  const fmt = (n, digits = 2) => Number.isFinite(n) ? n.toFixed(digits) : '—';
  const unit = (n, suffix) => Number.isFinite(n) ? fmt(n) + suffix : '—';
  const colors = {冰点:'ice',修复:'repair',主升:'rise',分歧:'divide',退潮:'retreat',混沌:'mixed',待核:'unknown'};
  const stageClass = state => 'ec-' + (colors[state] || 'unknown');
  function node(tag, text, cls) {
    const obj = document.createElement(tag);
    if (cls) obj.className = cls;
    if (text != null) obj.textContent = text;
    return obj;
  }
  function link(text, view, key, day) {
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('researchTab', view);
    url.searchParams.set(key, day);
    url.hash = 'index-strategy';
    const a = node('a', text);
    a.href = url;
    return a;
  }
  function table(headers, rows) {
    const box = node('div', null, 'ec-scroll'), t = node('table', null, 'ec-table');
    const head = t.createTHead().insertRow(), body = t.createTBody();
    for (const label of headers) head.append(node('th', label));
    for (const cells of rows) {
      const row = body.insertRow();
      for (const value of cells) {
        const cell = row.insertCell();
        if (value instanceof Node) cell.append(value);
        else cell.textContent = value;
      }
    }
    box.append(t);
    return box;
  }
  let report, date, dates = [], filter = '';
  function jump(day) {
    filter = '';
    el('ecPhase').value = '';
    select(day);
  }
  function runs(days) {
    const result = [];
    for (const day of days) {
      const r = report.days[day], last = result.at(-1);
      if (last && last.state === r.state && last.start === r.phaseStart) {
        last.end = day;
        last.length++;
      } else {
        result.push({state:r.state, start:r.phaseStart, first:day, end:day, length:1});
      }
    }
    return result;
  }
  function periodButton(part) {
    const button = node('button', null, 'ec-segment '+stageClass(part.state));
    button.type = 'button';
    const start = part.start || part.first;
    const span = start === part.end ? start : start+' 至 '+part.end;
    button.append(node('b', part.state), node('small', span), node('small', part.end === date ? '截至所选日' : '已结束'));
    if (part.end === date) button.setAttribute('aria-current','step');
    const target = report.days[start] ? start : part.first;
    button.title = '回看 '+target+' 收盘';
    button.onclick = () => jump(target);
    const li = node('li');
    li.append(button);
    return li;
  }
  function drawJourney(r, past) {
    const box = el('ecJourney');
    const cycle = r.cycleStart;
    const ds = cycle ? past.filter(d => d >= cycle) : past.slice(-60);
    const parts = runs(ds), list = node('ol'), title = cycle ? '本轮阶段路径' : '最近阶段路径';
    box.replaceChildren(node('h3', title));
    if (!cycle) box.append(node('p','可用记录内尚未确认本轮冰点，以下展示最近阶段。','ix-note'));
    else if (cycle < dates[0]) box.append(node('p','本轮冰点早于公开日期窗口，以下展示窗口内可回看的阶段。','ix-note'));
    if (parts.length > 6) {
      const earlier = node('details'), old = node('ol');
      for (const part of parts.slice(0,-6)) old.append(periodButton(part));
      earlier.append(node('summary','查看更早的 '+(parts.length-6)+' 个阶段'),old);
      box.append(earlier);
    }
    for (const part of parts.slice(-6)) list.append(periodButton(part));
    box.append(list);
  }
  function drawTrend(past) {
    const box = el('ecTrend'), ds = past.slice(-60), parts = runs(ds);
    const strip = node('div', null, 'ec-strip');
    strip.setAttribute('role','group'); strip.setAttribute('aria-label','阶段色带，可回看区间起点');
    for (const p of parts) {
      const btn = node('button', null, stageClass(p.state));
      btn.type = 'button';
      btn.style.flexGrow = String(p.length);
      btn.title = p.state+' · '+p.first+' 至 '+p.end+'，回看 '+p.first;
      btn.setAttribute('aria-label', btn.title);
      btn.onclick = () => jump(p.first);
      strip.append(btn);
    }
    const chart = node('div',null,'ec-chart');
    chart.setAttribute('role','group'); chart.setAttribute('aria-label','每日强弱分，可选择交易日');
    for (const day of ds) {
      const row = report.days[day], btn = node('button',null,'ec-bar');
      btn.type = 'button'; btn.style.setProperty('--score',(row.score ?? 0)+'%');
      btn.title = day+' '+row.state+'阶段，单日'+row.dayTone+'，'+fmt(row.score,1)+'分';
      btn.setAttribute('aria-label', btn.title);
      if (day === date) btn.setAttribute('aria-current','date');
      btn.onclick = () => jump(day);
      chart.append(btn);
    }
    const axis = node('div',null,'ec-axis'), legend = node('div',null,'ec-key');
    axis.append(node('span', ds[0]),node('span',date));
    for (const phase of [...new Set(parts.map(p => p.state))]) {
      const label = node('span');
      label.append(node('i',null,stageClass(phase)),phase);
      legend.append(label);
    }
    box.replaceChildren(node('p','色带按阶段持续天数绘制。下方柱高为单日强弱分，点选柱可回看当天。','ix-note'),strip,chart,axis,legend);
  }
  function pair(title, value) {
    const box = node('div',null,'ec-pair');
    box.append(node('small',title),node('b',value));
    return box;
  }
  function drawPhase(r, past) {
    const verdict = node('div',null,'ec-verdict '+stageClass(r.state)), name = node('div');
    name.append(node('small',date+' 收盘阶段'),node('strong',r.state));
    if (r.phaseStart && r.run) name.append(node('span','第 '+r.run+' 个交易日','ec-run'));
    verdict.append(name, pair('本阶段确认日',r.phaseStart || '待核'),
      pair('本轮冰点起点',r.cycleStart ? r.cycleStart+' · 第 '+r.cycleDay+' 日' : '尚未确认'));
    const transition = r.fromPhase && r.fromPhase !== r.state ? '由'+r.fromPhase+'转入'+r.state+'。' : '';
    const explanation = node('p',transition+(r.reason || ''),'ec-context');
    const pending = node('div',null,'ec-confirm');
    const transitions = report.method.transitions[r.state] || [];
    if (r.candidate) {
      const path = transitions.find(([,target]) => target === r.candidate);
      pending.append(node('b','待确认方向　'+r.candidate+'　已连续 '+r.confirmCount+' 个收盘，需至少 '+report.method.confirmationDays+' 个'),
        node('div',path ? report.method.phaseRules[path[0]].replace('达到上面的强势条件','达到强势条件（详见判定规则）') : ''));
      if (r.run < report.method.minPhaseDays) {
        pending.append(node('div','原阶段须满 '+report.method.minPhaseDays+' 个交易日才可确认切换。','ix-note'));
      }
    } else if (r.state === '待核') pending.textContent = '等待足够的连续有效收盘。';
    else pending.textContent = '从'+r.state+'可继续观察的方向为 '+transitions.map(([,target]) => target).join('、')+'。';
    el('ecDetails').replaceChildren(verdict,explanation,pending);
    drawJourney(r,past); drawTrend(past);
  }
  function drawTape(r) {
    const c = r.counts;
    const note = node('p',null,'ec-context');
    note.append(node('b','单日'+r.dayTone+'　'+fmt(r.score,1)+' / 100 分'),
      document.createTextNode('　近三日均分 '+fmt(r.phaseScore,1)+'，较此前三日变化 '+(r.delta3>0?'+':'')+fmt(r.delta3,1)+' 分。'));
    const index = node('p','沪深 300 当日 '+unit(r.indexChange,'%')+'，主板 '+c.limitUp+' 家封涨停、'+c.limitDown+' 家跌停。','ix-note');
    const support = [c.rising+' 家上涨 / '+c.comparable+' 家可比',
      '涨停 '+c.limitUp+' 家、跌停 '+c.limitDown+' 家 / '+c.traded+' 家',
      c.previousComparable+' 只昨日封板股有可比收盘', c.limitUp+' 家封住 / '+c.touched+' 家触板',
      c.promoted+' 家晋级 / '+c.previousComparable+' 家可比'];
    const rows = report.method.factors.map((f,i) => [f[1],unit(r.raw[i],f[3]),unit(r.percentiles[i],'%'),f[2]+'%',support[i]]);
    const ladder = node('p',null,'ec-ladder');
    ladder.append(node('b','连板梯队　'),document.createTextNode('首板 '+c.firstBoards+' 家、二板 '+c.secondBoards+' 家、三板及以上 '+c.higherBoards+' 家，最高 '+c.height+' 板。昨日 '+c.previousHeight+' 板高标中，'+c.brokenLeaders+' / '+c.previousLeaders+' 家当日确认断板。'),
      node('br'),document.createTextNode('触板后收盘未封 '+c.opened+' / '+c.touched+' 家，炸板率 '+unit(c.touched ? 100*c.opened/c.touched : null,'%')+'。'));
    const links = node('div',null,'ec-links');
    links.append(link('查看当天节点龙、题材与低位试错','cycle','nodeDragonDate',date),link('查看当天公告选股与个股 K 线','events','eventDate',date));
    el('ecTape').replaceChildren(note,index,table(['盘面指标','当天数值','历史百分位','权重','计算依据'],rows),ladder,links);
  }
  function matchingDates() { return dates.filter(d => !filter || report.days[d].state === filter); }
  function select(day, write=true) {
    const matches = matchingDates();
    if (!matches.length) return;
    let note = '';
    if (!matches.includes(day)) {
      day = matches.filter(d => d<=day).at(-1) || matches[0];
      note = '所选日期没有匹配收盘，已显示 '+day+'。';
    }
    date=day; el('ecDate').value=day; el('ecPrev').disabled=matches[0]===day; el('ecNext').disabled=matches.at(-1)===day;
    if (write) {
      const url = new URL(location.href);
      url.searchParams.set('researchTab','emotion'); url.searchParams.set('emotionDate',day);
      if (filter) url.searchParams.set('emotionPhase', filter); else url.searchParams.delete('emotionPhase');
      history.replaceState(history.state,'',url);
    }
    el('ecMessage').textContent = note;
    if (visible()) el('asof').textContent = day;
    const r = report.days[day];
    drawPhase(r,dates.slice(0,dates.indexOf(day)+1));
    drawTape(r);
  }
  function renderStudy() {
    const period = report.attribution.periods.find(p => p.id===el('ecPeriod').value);
    const data = period?.stats[el('ecStrategy').value];
    if (!data) return;
    const phases = report.method.phases.slice();
    if (data['待核']?.signals) phases.push('待核');
    const rows = phases.map(p => {
      const s = data[p]; let last='无信号';
      if (s.lastSignalDate) {
        last=link(s.lastSignalDate,'events','eventDate',s.lastSignalDate);
        const url=new URL(last.href); url.searchParams.set('eventPick',el('ecStrategy').value);
        url.searchParams.set('eventAccount',period.id==='holdout'?'holdout':period.id==='forward'?'forward':'year'); last.href=url;
      }
      return [p,s.signals,s.closed,s.wins,unit(s.winRate,'%'),unit(s.payoff,' 倍'),s.hitDays+' / '+s.settledDays,unit(s.dateHitRate,'%'),last];
    });
    el('ecStudy').replaceChildren(table(['信号日阶段','入选笔数','已平仓','盈利笔数','出手胜率','盈亏比','命中 / 已结算日','日期命中率','最近有信号日'],rows),
      node('p','同策略、同信号日已结算股票的等权平均扣费收益大于零，记为命中一天。只统计已结算的信号日。','ix-note'));
  }
  async function load() {
    if (!visible()) return;
    try {
      report = await window.mainboardCycle.read();
      if (!visible()) return;
      dates=Object.keys(report.days).sort();
      el('ecDate').min=dates[0]; el('ecDate').max=report.asOf;
      const p=el('ecPeriod'), s=el('ecStrategy'), q=new URL(location.href).searchParams;
      if (!p.options.length) {
        const phases=[...report.method.phases,...(report.totals['待核']?['待核']:[])];
        for (const state of phases) {
          const opt = new Option(state,state); opt.disabled=!report.totals[state];
          el('ecPhase').add(opt);
        }
        p.replaceChildren(...report.attribution.periods.map(v => new Option(v.label,v.id))); p.value='holdout';
        s.replaceChildren(...report.attribution.strategies.map(v => new Option(v.name,v.id)));
        if (report.attribution.primary) s.value=report.attribution.primary;
        const src=el('ecSources');
        for (const row of report.sources) {
          if (!/^https:\/\//.test(row.url)) continue;
          const a=node('a',row.name); a.href=row.url;a.target='_blank';a.rel='noopener';src.append(a);
        }
        const method=el('ecMethod'), rules=report.method;
        method.append(node('p',rules.cycleAnchor),node('p',rules.continuity),node('p',rules.initialization));
        const paths = rules.phases.map(state => [state,rules.transitions[state].map(([,target])=>target).join('、')]);
        method.append(table(['当前阶段','后续方向（从左至右按优先级）'],paths));
        const labels={cold:'极弱',weak:'偏弱',strong:'强势',recovering:'回升',fading:'走弱',balanced:'均衡',strain:'分歧压力'};
        const list=node('ul');
        for (const [key,desc] of Object.entries(rules.phaseRules)) {
          const li=node('li');li.append(node('b',(labels[key]||key)+'　'),desc);list.append(li);
        }
        method.append(list);
      }
      filter=q.get('emotionPhase')||'';
      if (!report.totals[filter]) filter='';
      el('ecPhase').value=filter;
      select(q.get('emotionDate')||date||dates.at(-1),false);renderStudy();
    } catch (e) {
      el('ecMessage').textContent='多日情绪周期数据暂未就绪。';
      const btn=node('button','重新加载','method-btn');btn.onclick=load;el('ecMessage').append(btn);
    }
  }
  el('ecDate').onchange=e=>{if(report && e.target.value)select(e.target.value);};
  el('ecPhase').onchange=e=>{filter=e.target.value;if(report)select(date);};
  function step(n) {
    const ds=matchingDates(), next=ds[ds.indexOf(date)+n];
    if (next) select(next);
  }
  el('ecPrev').onclick=()=>{if(report)step(-1);};
  el('ecNext').onclick=()=>{if(report)step(1);};
  el('ecLatest').onclick=()=>{if(report)select(matchingDates().at(-1));};
  el('ecPeriod').onchange=renderStudy;el('ecStrategy').onchange=renderStudy;
  addEventListener('emotion-enter',load);
  if (visible()) load();
})();
