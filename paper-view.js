(() => {
  'use strict';
  const stateNames={pending:'待下个开盘',held:'模拟持有',closed:'已结束',missed:'未成交'};
  function el(tag,text,className) {
    const e=document.createElement(tag);
    if(text!=null)e.textContent=text;
    if(className)e.className=className;
    return e;
  }
  const pct=n=>(n>0?'+':'')+(100*n).toFixed(2)+'%';
  const num=n=>Number(n).toLocaleString('zh-CN');
  window.PaperDaily = function mountPaper(container) {
    const card=el('section',null,'card paper-panel');
    const h=el('div',null,'card-head');const title=el('div');
    title.append(el('h2','主板前向模拟账本'));const sub=el('p','正在读取模拟账本…');title.append(sub);h.append(title);
    const summary=el('div',null,'paper-counts');
    const nav=el('p',null,'caption');const note=el('p',null,'caption');
    const filter=el('select');filter.setAttribute('aria-label','筛选模拟状态');
    for(const [key,label] of Object.entries({all:'全部模拟记录',...stateNames}))filter.add(new Option(label,key));
    const wrap=el('div',null,'table-wrap');const t=el('table'),head=t.createTHead().insertRow();
    for(const label of ['股票 / 代码','信号日','模拟状态','建仓日','退出日','扣费后收益','说明'])head.append(el('th',label));
    const rows=t.createTBody();wrap.append(t);
    const more=el('button','显示更多记录','pill');
    const method=el('details',null,'risk-details');method.append(el('summary','前向模拟口径'),el('p','从首次留档的收盘开始记录。信号当日冻结；下一交易日按可用现金和前收盘净值 10% 上限均分，未成交的名额不补。双边总成本 0.31%，模拟份额可分割；T+1 起限价止盈 1.5%，最多持有 20 个交易日。停牌或跌停无法卖出时递延。','caption'),
      el('p','持仓用前复权日线和重叠收盘价衔接除权。股票缺价时延用最近估值，失去行情或退市后仍待取得结算依据。停服期间只用留存信号和可恢复日线处理已有订单及持仓，漏扫日不补造选股；补估使用可取得的日线与股票名称推算涨跌停。','caption'));
    card.append(h,summary,nav,note,filter,wrap,more,method);container.append(card);
    let data=null,limit=50;
    function render() {
      if(!data)return;
      const days=data.days, last=days.at(-1), c=data.counts;
      if(!last){sub.textContent='近五年内没有归档观测日。';more.hidden=true;return;}
      sub.textContent=days[0].date+' 开始 · 截至 '+data.asOf+' 收盘 · '+data.primary.name;
      summary.replaceChildren();
      for(const [label,value] of [['累计入选',c.total],['待下个开盘',c.pending],['模拟持有',c.held],['未成交',c.missed],['已结束',c.closed]]) {
        const span=el('span',label+' ');span.append(el('b',num(value)));summary.append(span);
      }
      nav.textContent=data.windowNote || '当日新增信号 '+num(last.signals)+' 只，收盘净值 '+Number(data.equity).toFixed(4)+'，累计模拟收益 '+pct(data.equity-1)+'。';
      const gaps=(data.gaps||[]).map(g=>g.sessions==null
        ?g.after+' 之后至 '+g.before+' 之前（超出日历窗口）'
        :g.start+(g.end!==g.start?' 至 '+g.end:'')+'（'+g.sessions+' 个交易日）');
      note.textContent=(gaps.length?'未留存选股快照的日期为 '+gaps.join('、')+'。':'开始跟踪以来的交易日均已留存收盘选股快照。')+
        (last.stalePositions?'目前 '+num(last.stalePositions)+' 笔持仓延用最近可得估值。':'');
      const all=data.records.filter(r=>filter.value==='all'||r.state===filter.value).reverse();
      rows.replaceChildren();
      for(const r of all.slice(0,limit)) {
        const row=rows.insertRow(), stock=row.insertCell();stock.className='stock';stock.append(el('span',r.name),el('small',r.code));
        const marked=r.state==='held'?r.units*r.mark/r.paid-1:null;
        const values=[r.signalDay,stateNames[r.state],r.start||'—',r.end||'—',
          r.net!=null?pct(r.net):marked!=null?pct(marked)+'（估值）':'—',r.reason||'—'];
        for(const value of values)row.insertCell().textContent=value;
      }
      if(!all.length){const td=rows.insertRow().insertCell();td.colSpan=7;td.className='empty';td.textContent=c.total?'该状态暂无记录':'跟踪开始以来暂无入选记录';}
      more.hidden=all.length<=limit;
    }
    filter.onchange=()=>{limit=50;render();};
    more.onclick=()=>{limit+=100;render();};
    return async function refresh() {
      try {
        const r=await pagesFetch('/api/all/paper',{cache:'no-cache'});
        if(!r.ok)throw Error(String(r.status));
        data=await r.json();render();
      }catch(e){note.textContent='前向模拟账本暂不可用，状态 '+e.message+'。';more.hidden=true;}
    };
  };
})();
