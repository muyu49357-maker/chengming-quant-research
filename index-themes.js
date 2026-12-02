'use strict';
function poolBreakText(pool, missing) {
  if (!pool || !Number.isFinite(pool.sealed) || !Number.isFinite(pool.broken)) return missing;
  const attempts = pool.broken + pool.sealed;
  if (!attempts) return '—（0 / 0）';
  if (!Number.isFinite(pool.rate)) return missing;
  return pool.rate.toFixed(2) + '%（' + pool.broken + ' / ' + attempts + '）';
}
function sealClock(value) {
  if (!value) return '—';
  const raw = String(value);
  if (/^\d{2}:\d{2}:\d{2}$/.test(raw)) return raw;
  if (/^\d{5,6}$/.test(raw)) return raw.padStart(6,'0').replace(/^(..)(..)(..)$/, '$1:$2:$3');
  return '—';
}
(() => {
  const root = document.getElementById('ixThemes');
  if (!root) return;
  function make(tag, text, cls) {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (cls) element.className = cls;
    return element;
  }
  function render(data, date) {
    const title = make('h3','原梯队的题材与板高龙头');
    root.replaceChildren(title);
    root.append(make('p','本页沿用指数策略原归档的连板梯队。情绪周期研究使用同花顺完整涨停池逐股重建连续板。','ix-note'));
    const cycle = make('button','查看当日情绪周期与低位补涨候选 →','method-btn');
    cycle.type='button';
    cycle.onclick=()=>dispatchEvent(new CustomEvent('cycle-open-date',{detail:{date}}));
    root.append(cycle);
    if (!data || data.date !== date) {
      root.append(make('p','该交易日缺少可核验的涨停原因，无法判定题材龙头。','ix-note'));
      return;
    }
    const {groups,byCode} = data;
    const led = new Map();
    for (const group of groups) for (const code of group.leaders) {
      if (!led.has(code)) led.set(code,[]);
      led.get(code).push(group.name);
    }
    for (const li of document.querySelectorAll('#ixLadder [data-ix-stock-code]')) {
      const code = li.dataset.ixStockCode, stock = byCode[code];
      li.querySelector('.ix-stock-reason')?.remove();
      const notes = make('small',stock ? stock.tags.join('、') : '题材未核验','ix-stock-reason');
      if (led.has(code)) notes.append(make('strong',led.get(code).join('、')+' 板高龙头'));
      li.append(notes);
    }
    root.append(make('p',date+' · 题材已核对 '+Object.keys(byCode).length+' / '+data.ladderCount+' 只涨停股。同股可有多个题材。','ix-note'));
    root.append(make('p','主板收盘炸板率 '+poolBreakText(data.marketBreak,'暂无完整分母')+'。分母为收盘涨停家数与炸板家数之和。','ix-note'));
    const choices = make('div',null,'ix-theme-filter');
    const groupSelect = make('select'), breadthSelect = make('select');
    const label = make('label','选择题材'), breadthLabel = make('label','题材范围');
    label.append(groupSelect); breadthLabel.append(breadthSelect);
    breadthSelect.add(new Option('至少两只涨停','multi'));
    breadthSelect.add(new Option('全部（含单只观察）','all'));
    const details = make('div',null,'ix-theme-detail');
    const board = make('div',null,'ix-theme-leaders');
    choices.append(breadthLabel,label);
    function selectedGroup() {
      const g = groups.find(item => item.name === groupSelect.value);
      details.replaceChildren();
      if (!g) {
        details.append(make('p','此范围没有可核验的题材。','ix-note'));
        return;
      }
      const leaderNames = g.leaders.map(c=>byCode[c].name).join('、');
      details.append(make('h4',g.name+' · '+(leaderNames?'板高龙头 '+leaderNames:'单只观察')));
      details.append(make('p','当日题材炸板率 '+poolBreakText(g.themeBreak,'缺少完整分母')+'。昨日同题材涨停股的今日炸板率 '+poolBreakText(g.priorThemeBreak,'—')+'。','ix-note'));
      const list = make('ul');
      for (const code of g.codes) {
        const s = byCode[code], row = make('li');
        row.append(make('b',s.name+' '+code),make('span',s.level+' 板 · 首次封板 '+sealClock(s.first)+' · 最后封板 '+sealClock(s.last)+' · 开板 '+(Number.isInteger(s.openCount) ? s.openCount+' 次':'—')));
        if (g.leaders.includes(code)) row.append(make('strong','板高龙头'));
        list.append(row);
      }
      details.append(list);
    }
    function setRange() {
      const items = groups.filter(g => breadthSelect.value==='all' || g.codes.length>=2);
      const old = groupSelect.value;
      groupSelect.replaceChildren(...items.map(g => new Option(g.name+'（'+g.codes.length+'只）',g.name)));
      if (items.some(g=>g.name===old)) groupSelect.value=old;
      board.replaceChildren();
      for (const g of items.filter(g=>g.leaders.length).slice(0,5)) {
        const button=make('button',g.name+' · '+g.leaders.map(c=>byCode[c].name).join('、')+' '+g.level+'板');
        button.type='button';
        button.onclick=()=>{groupSelect.value=g.name;selectedGroup();};
        board.append(button);
      }
      selectedGroup();
    }
    breadthSelect.onchange=setRange; groupSelect.onchange=selectedGroup;
    root.append(choices,board,details);
    const note=make('p','组内至少两只涨停才标板高龙头。先比连续封板数，再比首次封板时间，仍相同则并列。题材按来源当日涨停原因归组，历史记录可能有事后修订。澄清、否认等标签仅作说明。','ix-note');
    const source=make('a','核对当日同花顺涨停池');
    source.href=data.source; source.target='_blank'; source.rel='noopener noreferrer';
    note.append(' ',source); root.append(note);
    setRange();
  }
  window.addEventListener('ix-day-ready',e=>render(e.detail.themes,e.detail.date));
})();
