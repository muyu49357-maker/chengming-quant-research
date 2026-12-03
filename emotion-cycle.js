'use strict';
(() => {
  const el = id => document.getElementById(id);
  const visible = () => !el('indexStrategy').hidden && !el('emotionView').hidden;
  const fmt = (n, decimals=2) => Number.isFinite(n) ? n.toFixed(decimals) : '—';
  const unit = (n, suffix) => Number.isFinite(n) ? fmt(n) + suffix : '—';
  const css = state => ({'冰点':'ice','混沌':'mixed','主升':'rise'}[state] || 'unknown');
  function node(tag, text, cls) {
    const obj = document.createElement(tag);
    if (cls) obj.className = cls;
    if (text!=null) obj.textContent = text;
    return obj;
  }
  function link(text, view, key, date) {
    const url=new URL(location.href);
    url.search=''; url.searchParams.set('researchTab',view); url.searchParams.set(key,date); url.hash='index-strategy';
    const a=node('a',text); a.href=url; return a;
  }
  function table(headers, rows) {
    const box=node('div',null,'ec-scroll'), t=node('table',null,'ec-table');
    const head=t.createTHead().insertRow(), body=t.createTBody();
    headers.forEach(s=>head.append(node('th',s)));
    rows.forEach(cells=>{
      const r=body.insertRow(); cells.forEach(value=>{
        const cell=r.insertCell();
        if(value instanceof Node)cell.append(value);else cell.textContent=value;
      });
    });
    box.append(t);return box;
  }
  let report, task, date, dates=[], phase='';
  function drawTrend() {
    const dest=el('ecTrend'); dest.replaceChildren();
    const end=dates.indexOf(date)+1, ds=dates.slice(Math.max(0,end-60),end);
    const chart=node('div',null,'ec-chart'); chart.setAttribute('role','group');chart.setAttribute('aria-label','每日强弱分数，点选日期');
    ds.forEach(day=>{
      const row=report.days[day], btn=node('button',null,'ec-bar '+css(row.state));
      btn.type='button'; btn.style.setProperty('--score',(row.score??1)+'%');
      const label=day+' '+row.state+' '+fmt(row.score,1)+'分';
      btn.title=label; btn.setAttribute('aria-label',label);
      if(day===date)btn.setAttribute('aria-current','date');
      btn.onclick=()=>{phase=''; el('ecPhase').value=''; select(day);};
      chart.append(btn);
    });
    const axis=node('div',null,'ec-axis');
    axis.append(node('span',ds[0]),node('span','冰点 · 混沌 · 主升'),node('span',date));
    dest.append(chart,axis);
  }
  function select(day, write=true) {
    const matches=dates.filter(d=>!phase||report.days[d].state===phase);
    if(!matches.length)return;
    let note='';
    if(!matches.includes(day)){
      const wanted=day;day=matches.filter(v=>v<=wanted).at(-1)||matches[0];
      note='所选日期没有匹配收盘，已显示 '+day+'。';
    }
    date=day;el('ecDate').value=day;el('ecPrev').disabled=matches[0]===day;el('ecNext').disabled=matches.at(-1)===day;
    if(write){
      const url=new URL(location.href);url.searchParams.set('researchTab','emotion');url.searchParams.set('emotionDate',day);
      history.replaceState(history.state,'',url);
    }
    el('ecMessage').textContent=note;
    if(visible())el('asof').textContent=day;
    const r=report.days[day], c=r.counts, detail=el('ecDetails');
    const verdict=node('div',null,'ec-verdict '+css(r.state));
    verdict.append(node('strong',r.state),node('span',fmt(r.score,1)+' / 100 分　·　连续 '+r.run+' 个交易日'));
    const context=node('p',null,'ix-note');
    context.textContent='沪深 300 当日 '+unit(r.indexChange,'%')+'，主板 '+c.limitUp+' 家封涨停、'+c.limitDown+' 家跌停。近三日有 '+r.strongDays+' 天达到 60 分。';
    const support=[
      c.rising+' 家上涨 / '+c.comparable+' 家可比',
      '涨停 '+c.limitUp+' 家、跌停 '+c.limitDown+' 家 / '+c.traded+' 家',
      c.previousComparable+' 只昨日封板股有可比收盘',
      c.limitUp+' 家封住 / '+c.touched+' 家触板',
      c.promoted+' 家晋级 / '+c.previousComparable+' 家可比'
    ];
    const rows=report.method.factors.map((f,i)=>[f[1],unit(r.raw[i],f[3]),unit(r.percentiles[i],'%'),f[2]+'%',support[i]]);
    const ladder=node('p',null,'ec-ladder');
    const broken=c.previousHeight>=4&&c.previousLeaders>0&&c.previousLeaders===c.brokenLeaders;
    ladder.append(node('b','连板梯队　'),document.createTextNode('首板 '+c.firstBoards+' 家，二板 '+c.secondBoards+' 家，三板及以上 '+c.higherBoards+' 家。最高 '+c.height+' 板。昨日 '+c.previousHeight+' 板高标中，'+c.brokenLeaders+' / '+c.previousLeaders+' 家当日确认断板。'),
      node('br'),document.createTextNode('触板后收盘未封 '+c.opened+' / '+c.touched+' 家，炸板率 '+unit(c.touched?100*c.opened/c.touched:null,'%')+'。'),
      node('br'),link(broken?'昨日高标全部断板，查看当日低位试错候选':'查看当日节点龙、题材与低位试错记录','cycle','nodeDragonDate',date));
    const priorState=report.days[dates[dates.indexOf(date)-1]]?.state;
    if(priorState && priorState!==r.state){
      const transition = priorState==='冰点'&&r.state==='混沌' ? '冰点后脱离极弱区，持续修复仍待确认。' :
        priorState==='主升'&&r.state==='混沌' ? '此前的主升条件已失效，观察高标接力与低位试错。' :
        '当日首次满足当前阶段的判定条件。';
      context.append(document.createTextNode(' 上一交易日为'+priorState+'。'+transition));
    }
    const entries=link('查看这一天的公告选股与个股 K 线','events','eventDate',date);
    detail.replaceChildren(verdict,context,table(['盘面指标','当天数值','历史百分位','权重','计算依据'],rows),ladder,entries);
    drawTrend();
  }
  function renderStudy(){
    const period=report.attribution.periods.find(p=>p.id===el('ecPeriod').value);
    const data=period?.stats[el('ecStrategy').value];
    if(!data)return;
    const out=el('ecStudy');
    const phases=['冰点','混沌','主升']; if(data['待核']?.signals)phases.push('待核');
    const rows=phases.map(p=>{
      const s=data[p];let last='无信号';
      if(s.lastSignalDate){
        last=link(s.lastSignalDate,'events','eventDate',s.lastSignalDate);
        const url=new URL(last.href);url.searchParams.set('eventPick',el('ecStrategy').value);
        url.searchParams.set('eventAccount',period.id==='holdout'?'holdout':period.id==='forward'?'forward':'year');last.href=url;
      }
      return [p,s.signals,s.closed,s.wins,unit(s.winRate,'%'),unit(s.payoff,' 倍'),s.hitDays+' / '+s.settledDays,unit(s.dateHitRate,'%'),last];
    });
    out.replaceChildren(table(['信号日情绪','入选笔数','已平仓','盈利笔数','出手胜率','盈亏比','命中 / 已结算日','日期命中率','最近有信号日'],rows),
      node('p','日期命中按同策略、同信号日已结算股票的等权平均扣费收益大于零。未成交不产生胜负；有待核或未平仓的信号日待结算。分组是历史归因，较少的平仓笔数会放大胜率波动。','ix-note'));
  }
  async function load(){
    if(!visible())return;
    try{
      if(!task) task=pagesFetch('/api/all/emotion-cycle',{cache:'no-cache'}).then(response=>{
        if(!response.ok)throw Error('HTTP '+response.status);
        return response.json();
      });
      report=await task;
      if(!visible())return;
      dates=Object.keys(report.days).sort();
      el('ecDate').min=dates[0];el('ecDate').max=report.asOf;
      const p=el('ecPeriod'),s=el('ecStrategy');
      if(!p.options.length){
        p.replaceChildren(...report.attribution.periods.map(v=>new Option(v.label,v.id)));
        p.value='holdout';
        s.replaceChildren(...report.attribution.strategies.map(v=>new Option(v.name,v.id)));
        if(report.attribution.primary)s.value=report.attribution.primary;
        const src=el('ecSources');src.append(node('p','价格与成交量来源','ix-note'));
        for(const row of report.sources){ const a=node('a',row.name);if(/^https:\/\//.test(row.url))a.href=row.url;a.target='_blank';a.rel='noopener';src.append(a,document.createTextNode('　'));}
      }
      select(new URL(location.href).searchParams.get('emotionDate')||date||dates.at(-1),false);
      renderStudy();
    }catch(e){task=null;el('ecMessage').textContent='情绪日历读取失败。';const btn=node('button','重新加载','method-btn');btn.onclick=load;el('ecMessage').append(btn);}
  }
  el('ecDate').onchange=e=>{if(report&&e.target.value)select(e.target.value);};
  el('ecPhase').onchange=e=>{phase=e.target.value;if(report)select(date);};
  function step(n){
    const ds=dates.filter(d=>!phase||report.days[d].state===phase);
    const ix=ds.indexOf(date); if(ds[ix+n])select(ds[ix+n]);
  }
  el('ecPrev').onclick=()=>step(-1);el('ecNext').onclick=()=>step(1);el('ecLatest').onclick=()=>{if(report)select(dates.filter(d=>!phase||report.days[d].state===phase).at(-1));};
  el('ecPeriod').onchange=renderStudy;el('ecStrategy').onchange=renderStudy;
  addEventListener('emotion-enter',load);
  if(visible())load();
})();
