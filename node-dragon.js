'use strict';
(() => {
  const el=id=>document.getElementById(id);
  const panel=el('cycleView'),visible=()=>!panel.hidden&&!el('indexStrategy').hidden;
  const dateString=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d);
  const fmt=(x,n=0)=>Number.isFinite(x)?x.toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
  const pct=(x,signed=false)=>Number.isFinite(x)?(signed&&x>0?'+':'')+fmt(x,2)+'%':'—';
  const counts=x=>Number.isFinite(x)?fmt(x):'—';
  const make=(tag,txt,className)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(className)n.className=className;return n;};
  const names={research:'开发段',validation:'验证段',holdout:'全主板连续留出',holdout2024H2:'2024 年下半年',holdout2025:'2025 年',holdout2026:'2026 年截至研究日',securityHoldout:'时间与证券双隔离',forward:'独立前向'};
  let master,cached,current='',displayed='',cycle='',token=0;
  function query(){return new URL(location.href).searchParams;}
  function storeDate(date){const u=new URL(location.href);u.searchParams.set('researchTab','cycle');if(date)u.searchParams.set('nodeDragonDate',date);else u.searchParams.delete('nodeDragonDate');history.replaceState(history.state,'',u);}
  async function read(path){const res=await pagesFetch('/api/index-strategy/'+path,{cache:'no-cache'});if(!res.ok)throw Error('HTTP '+res.status);return res.json();}
  function sourceTime(v){
    if(v==null||v==='')return '待核';
    const t=String(v).trim();
    if(/^0+(?::0+)*$/.test(t))return '待核';
    if(/^\d{3,4}$/.test(t)){const s=t.padStart(4,'0');return s.slice(0,2)+':'+s.slice(2);}
    if(/^\d{5,6}$/.test(t)){const s=t.padStart(6,'0');return s.slice(0,2)+':'+s.slice(2,4)+':'+s.slice(4);}
    return t;
  }
  function prep(){
    const range=master.dates;el('ndDate').min=range[0];el('ndDate').max=range.at(-1);
    const specs=master.strategies||[],rule=specs.find(s=>s.id==='nodeDragon')||{};
    const explanation=typeof master.rule==='string'?master.rule:master.rule?.rule||rule.rule;
    el('ndRule').textContent=explanation||'根据断板日当天可观察的低位封板、成交和量比条件生成候选。';
    const periods=(master.periods||[]).slice();if(master.forward?.days>0)periods.push({...master.forward,id:'forward'});
    const h=periods.find(p=>p.id==='holdout')?.stats?.nodeDragon;
    const four=v=>v?.closed>=30&&v.winRate>60&&v.payoff>=1.5&&v.netReturn>0;
    el('ndVerdict').textContent=h?'独立固定规则 · 连续留出平仓 '+counts(h.closed)+' 笔，出手胜率 '+pct(h.winRate)+'，盈亏比 '+fmt(h.payoff,2)+'，扣费组合收益 '+pct(h.netReturn,true)+'。'+
      (four(h)?(h.pass===true?'该段四项均达标，数据覆盖已核实。':'该段满足四项数值，数据覆盖仍待核。'):'该段未同时满足四项门槛。'):'节点档案 '+range[0]+' 至 '+range.at(-1)+'。';
    const out=el('ndPeriods');out.replaceChildren();
    const rows=periods.filter(p=>p.stats?.nodeDragon);
    if(rows.length){
      const order=['holdout','holdout2024H2','holdout2025','holdout2026','securityHoldout','validation','research','forward'];
      rows.sort((a,b)=>(order.includes(a.id)?order.indexOf(a.id):90)-(order.includes(b.id)?order.indexOf(b.id):90));
      const section=make('div',null,'cycle-period'),wrap=make('div',null,'table-wrap'),table=make('table');
      table.setAttribute('aria-label','节点龙固定规则分段实测');const hr=table.createTHead().insertRow();
      const columns=['区间','平仓笔数','出手胜率','盈亏比','扣费收益','日期命中率','命中日 / 已结日','最大回撤'];
      for(const n of columns){const th=make('th',n);th.scope='col';hr.append(th);}
      const body=table.createTBody();
      for(const p of rows){
        const h=p.stats.nodeDragon,r=body.insertRow(),th=make('th',names[p.id]||p.label||p.id);th.scope='row';th.append(make('small',p.start+' 至 '+p.end));r.append(th);
        const values=[counts(h.closed),pct(h.winRate),fmt(h.payoff,2),pct(h.netReturn,true),pct(h.dateHitRate),counts(h.hitDays)+' / '+counts(h.settledDays),pct(h.maxDrawdown)];
        values.forEach((v,i)=>{const cell=r.insertCell();cell.textContent=v;cell.dataset.col=columns[i+1];});
      }
      wrap.append(table);section.append(wrap);out.append(section);
    }
    el('ndMethod').textContent=[master.validationNote,...(Array.isArray(master.method)?master.method:[]),master.sourceNote].filter(x=>typeof x==='string').join(' ');
  }
  function candidate(c,day){
    const a=make('article'),h=make('h4'),name=c.name||c.code,b=make('button',name+' '+c.code,'nd-stock');b.type='button';b.setAttribute('aria-label','查看'+name+'信号日 K 线');
    b.onclick=()=>window.researchCandles.openCandidate(day,{...c,strategy:'nodeDragon'},'节点龙');h.append(b);a.append(h);
    const rel=typeof c.relationship==='string'?c.relationship:'题材关系待核';
    a.append(make('p',counts(c.level)+' 板 · '+(c.theme||'题材待核')+' · '+rel));
    a.append(make('p','收盘 '+fmt(c.close,2)+' 元 · 量比 '+fmt(c.volumeRatio,2)+' 倍 · 成交额 '+(Number.isFinite(c.turnoverAmount)?fmt(c.turnoverAmount/1e8,2)+' 亿元':'待核')));
    a.append(make('p','首封 '+sourceTime(c.first)+' · 最后封板 '+sourceTime(c.last)+' · 开板 '+(Number.isFinite(c.openCount)?counts(c.openCount)+' 次':'待核'),'ix-note'));
    if(c.reason)a.append(make('p',c.reason));return a;
  }
  function draw(j){
    const output=el('ndDaily');output.replaceChildren(window.mainboardCycle.link(j.date, master.asOf));
    const leaders=j.leaders||[],stocks=j.candidates||[];
    if(j.reason)output.append(make('p',j.reason,'ix-note'));
    const board=[];
    if(Number.isFinite(j.previousHeight))board.push('昨日最高 '+counts(j.previousHeight)+' 板');
    if(Number.isFinite(j.breakRate))board.push('市场炸板率 '+pct(j.breakRate));
    if(board.length)output.append(make('p',board.join(' · '),'ix-note'));
    if(leaders.length){
      const list=make('ul',null,'nd-leaders'),status={continued:'当日续板',broken:'当日断板',unknown:'今日行情待核'};
      for(const l of leaders){
        const theme=Array.isArray(l.themes)?l.themes.join('、'):l.theme;
        const li=make('li'),name=l.name||l.code;
        if(j.status==='ready'&&l.status==='broken'){
          const b=make('button',name+' '+l.code,'nd-stock');b.type='button';b.setAttribute('aria-label','查看'+name+'原高标断板观察 K 线');
          b.onclick=()=>window.researchCandles.open(j.date,{name,code:l.code,rule:'原高标断板观察',breakObservation:j.date});
          li.append(b);
        }else li.append(name+' '+l.code);
        li.append(' · 此前 '+counts(l.level)+' 板 · '+(status[l.status]||'')+(theme?' · '+theme:''));list.append(li);
      }
      if(j.status==='no-node'){
        const d=make('details',null,'ix-stages');d.append(make('summary','查看昨日最高板 '+counts(leaders.length)+' 只'),list);output.append(d);
      }else output.append(make('h3',j.status==='ready'?'断板高标':'昨日最高板'),list);
    }
    if(j.status==='missing'&&!stocks.length){el('ndStatus').textContent='该日资料缺失，无法完整核验节点和入选。';return;}
    if(j.status==='no-node'){el('ndStatus').textContent='该日未确认高位断板节点。';return;}
    el('ndStatus').textContent=j.date+' · 断板高标 '+counts(leaders.length)+' 只 · 当日低位候选 '+counts(stocks.length)+' 只。'+(j.status==='missing'?'部分量价输入覆盖待核。':'');
    const coverage=[];
    if(Number.isFinite(j.evaluatedCount))coverage.push('已评估 '+counts(j.evaluatedCount)+' 只');
    if(Number.isFinite(j.eligibleCount))coverage.push('符合条件 '+counts(j.eligibleCount)+' 只');
    output.append(make('h3','低位试错候选'));if(coverage.length)output.append(make('p',coverage.join(' · '),'ix-note'));
    if(stocks.length){const grid=make('div',null,'nd-grid');for(const c of stocks)grid.append(candidate(c,j.date));output.append(grid);}
    else output.append(make('p','这个节点没有按规则模拟入选的低位股。','iex-empty'));
    if(!j.themeDataAvailable)output.append(make('p','当日缺少完整题材或分时封板档案，题材关系、封板时间与开板次数按可核实记录展示。','ix-note'));
    output.append(make('p','放量、封板和开板次数用于观察承接强弱。逐笔资金净流向未在此统计。','ix-note'));
  }
  async function loadDay(date){
    if(!master||!visible()||!dateString(date))return;
    const seq=++token;current=date;el('ndDate').value=date;el('ndDaily').replaceChildren();el('ndRetry').hidden=true;
    el('ndPrev').disabled=!master.dates.some(d=>d<date);el('ndNext').disabled=!master.dates.some(d=>d>date);
    if(!master.dates.includes(date)){displayed=date;el('ndStatus').textContent='该日没有已归档的节点行情，可查看相邻交易日。';return;}
    el('ndStatus').textContent='读取 '+date+' 的节点档案…';
    try{
      const j=await read('node-dragon-days/'+date+'.json');if(seq!==token||!visible())return;
      if(j.date!==date||!Array.isArray(j.candidates))throw Error('节点日档日期或候选不完整');draw(j);displayed=date;
    }catch(e){if(seq!==token||!visible())return;el('ndStatus').textContent='节点日档读取失败（'+e.message+'）。';el('ndRetry').hidden=false;}
  }
  function startDate(){const q=query();return [q.get('nodeDragonDate'),cycle,q.get('cycleDate'),master?.asOf,master?.dates.at(-1)].find(dateString);}
  async function enter(){
    if(!visible())return;
    try{
      if(!master){if(!cached)cached=read('node-dragon.json').finally(()=>{cached=null;});const r=await cached;if(!visible())return;
        if(!r.dates?.length)throw Error('节点日历缺失');if(!master){master=r;prep();}}
      const d=startDate();if(d!==displayed || d!==current || el('ndRetry').hidden===false)await loadDay(d);
    }catch(e){if(visible()){el('ndStatus').textContent='节点研究读取失败（'+e.message+'）。';el('ndRetry').hidden=false;}}
  }
  function pin(date){if(!dateString(date))return;storeDate(date);loadDay(date);}
  el('ndRetry').onclick=()=>master?loadDay(current):enter();
  el('ndDate').onchange=e=>pin(e.target.value);
  el('ndPrev').onclick=()=>master&&pin(master.dates.filter(d=>d<current).at(-1));
  el('ndNext').onclick=()=>master&&pin(master.dates.find(d=>d>current));
  el('ndFollow').onclick=()=>{storeDate(null);if(master)loadDay(startDate());};
  el('ndRecent').onclick=()=>{if(!master)return;
    const ds=Array.isArray(master.signalDates)?master.signalDates:master.signalDates?.nodeDragon||[];
    const last=ds.filter(d=>d<=current).at(-1);if(last)pin(last);else el('ndStatus').textContent='截至该日期没有已归档的低位候选。';};
  addEventListener('cycle-date-picked',e=>{cycle=e.detail?.date||'';if(visible()&&master&&!query().get('nodeDragonDate')&&dateString(cycle)&&current!==cycle)loadDay(cycle);});
  addEventListener('cycle-enter',enter);enter();
})();
