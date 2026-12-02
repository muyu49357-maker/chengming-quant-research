'use strict';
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
    const title = make('h3','题材与龙头');
    root.replaceChildren(title);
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
      if (led.has(code)) notes.append(make('strong',led.get(code).join('、')+' 龙头'));
      li.append(notes);
    }
    root.append(make('p',date+' · 题材已核对 '+Object.keys(byCode).length+' / '+data.ladderCount+' 只涨停股。同股可有多个题材。','ix-note'));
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
      details.append(make('h4',g.name+' · '+(leaderNames?'龙头 '+leaderNames:'单只观察')));
      const list = make('ul');
      for (const code of g.codes) {
        const s = byCode[code], row = make('li');
        row.append(make('b',s.name+' '+code),make('span',s.level+' 板 · 首封 '+s.first));
        if (g.leaders.includes(code)) row.append(make('strong','题材龙头'));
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
    const note=make('p','组内至少两只涨停才标龙头。先比连续封板数，再比首次封板时间，仍相同则并列。题材按来源当日涨停原因逐项归组，历史题材按日期向来源回查，可能有事后修订。澄清、否认等标签仅作说明。三段历史策略检验均未使用题材标签。','ix-note');
    const source=make('a','核对当日同花顺涨停池');
    source.href=data.source; source.target='_blank'; source.rel='noopener noreferrer';
    note.append(' ',source); root.append(note);
    setRange();
  }
  window.addEventListener('ix-day-ready',e=>render(e.detail.themes,e.detail.date));
})();
