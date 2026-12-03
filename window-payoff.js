'use strict';
(() => {
  const el=id=>document.getElementById(id);
  const datePattern=/^\d{4}-\d{2}-\d{2}$/;
  const labels={closed:'已平仓',open:'持有中',pending:'待下一交易日开盘',unfilled:'未成交'};
  const num=(n,dec=0)=>Number.isFinite(n)?n.toLocaleString('zh-CN',{minimumFractionDigits:dec,maximumFractionDigits:dec}):'—';
  const pct=(n,signed=false)=>Number.isFinite(n)?(signed && n>0?'+':'')+num(n,2)+'%':'—';
  const visible=()=>selectedView==='overview' && !el('payoff').hidden;
  let report,request,candles=new Set(),annual,periods,rules,dates;
  function node(tag,text,cls){
    const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;
  }
  function options(id,values){el(id).replaceChildren(...values.map(([v,t])=>new Option(t,v)));}
  async function read(path){
    const r=await pagesFetch(path,{cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status);return r.json();
  }
  function table(headers,records){
    const wrapper=node('div',null,'table-wrap'),t=node('table'),head=t.createTHead().insertRow(),body=t.createTBody();
    headers.forEach(text=>{const th=node('th',text);th.scope='col';head.append(th);});
    for(const values of records){
      const tr=body.insertRow();
      values.forEach((value,i)=>{
        const cell=i?tr.insertCell():node('th');
        if(!i){cell.scope='row';tr.append(cell);}else cell.dataset.col=headers[i];
        if(value instanceof Node)cell.append(value);else cell.textContent=value;
      });
    }
    wrapper.append(t);return wrapper;
  }
  function requested(){
    const q=new URL(location.href).searchParams;
    const paramDate=q.get('payoffDate'),paramPeriod=q.get('payoffYear');
    const period=paramPeriod==='years'||periods.has(paramPeriod)?paramPeriod:annual.find(p=>p.start<=paramDate && paramDate<=p.end)?.id||annual[0].id;
    const range=periods.get(period);
    el('wpPeriod').value=period;el('wpRule').value=rules.has(q.get('payoffRule'))?q.get('payoffRule'):'';
    const preferred=paramDate && datePattern.test(paramDate) && report.start<=paramDate && paramDate<=report.asOf && (!range||range.start<=paramDate && paramDate<=range.end);
    el('wpDate').value=preferred?paramDate:range?.end||report.asOf;
  }
  function save(){
    const u=new URL(location.href);
    u.searchParams.set('payoffYear',el('wpPeriod').value);
    u.searchParams.set('payoffDate',el('wpDate').value);
    if(el('wpRule').value)u.searchParams.set('payoffRule',el('wpRule').value);else u.searchParams.delete('payoffRule');
    history.replaceState(history.state,'',u);
  }
  function currentRules(){const id=el('wpRule').value;return id?[rules.get(id)]:report.rules;}
  function scorePeriods(){return el('wpPeriod').value==='years'?annual:[periods.get(el('wpPeriod').value)];}
  function dailyPeriod(day){return el('wpPeriod').value==='window'?periods.get('window'):annual.find(p=>p.start<=day && day<=p.end);}
  function renderScores(){
    const target=el('wpScores');target.replaceChildren();
    for(const p of scorePeriods()){
      target.append(node('h3',p.label+' · '+p.start+' 至 '+p.end));
      const active=currentRules(),evaluated=p.rows.filter(r=>active.some(rule=>rule.id===r.id));
      const passed=evaluated.filter(r=>r.closed>=30 && r.winRate>60 && r.payoff>=1.5 && r.netReturn>0);
      target.append(node('p',num(p.sessions)+' 个交易日。平仓至少30笔、胜率超过60%、盈亏比至少1.5且扣费收益为正的策略有 '+num(passed.length)+' / '+num(evaluated.length)+' 套。','ix-note'));
      const records=active.map(rule=>{
        const r=p.rows.find(s=>s.id===rule.id);
        return r?[rule.name,num(r.closed),num(r.wins),pct(r.winRate),Number.isFinite(r.payoff)?num(r.payoff,2)+' 倍':'—',
          pct(r.netReturn,true),pct(r.maxDrawdown),pct(r.avgWin)+' / '+pct(r.avgLoss),num(r.hitDays)+' / '+num(r.settledDays),pct(r.dateHitRate)]:
          [rule.name,...Array(9).fill('待核')];
      });
      target.append(table(['策略','平仓笔数','盈利笔数','出手胜率','盈亏比','扣费收益','最大回撤','平均盈利 / 亏损幅度','命中日 / 已结日','日期命中率'],records));
    }
    if(el('wpCurves').open)renderCurves();
  }
  function renderCurves(){
    const dest=el('wpCurveRows');dest.replaceChildren();
    for(const p of scorePeriods())for(const rule of currentRules()){
      const row=p.rows.find(r=>r.id===rule.id);
      if(!row?.curve?.length)continue;
      const curve=row.curve.filter(q=>Number.isFinite(q[1])).map(([date,equity])=>({date,equity}));
      if(!curve.length)continue;
      dest.append(node('h4',rule.name+' · '+p.label),node('p','平均仓位 '+pct(row.meanExposure)+' · '+num(row.signalDays)+' 个入选日 · 期末持有 '+num(row.open)+' 笔。','ix-note'),window.ResearchStudy.equityFigure({curve,name:rule.name}));
    }
  }
  function stockLink(date,id,code,trade){
    const name=report.names?.[code]||'',title=name && name!==code?name+' '+code:code;
    if(!candles.has(code))return title;
    const b=node('button',title,'nd-stock');b.type='button';b.setAttribute('aria-label','查看'+title+'信号日 K 线');
    b.onclick=()=>window.researchCandles.openCandidate(date,{code,name:name||code,strategy:id,trade},rules.get(id).name);return b;
  }
  function renderDay(){
    const day=el('wpDate').value,account=dailyPeriod(day),archive=report.daily[day],out=el('wpDayRows'),note=el('wpDayScope');
    out.replaceChildren();
    el('wpPrev').disabled=!day||day<=dates[0];el('wpNext').disabled=!day||day>=dates.at(-1);
    const active=currentRules();
    el('wpSignal').disabled=!dates.some(d=>d<=day && active.some(s=>report.daily[d]?.rules?.[s.id]?.codes?.length));
    if(!day){note.textContent='请选择交易日期。';return;}
    if(day<report.start||day>report.asOf){note.textContent='可查看 '+report.start+' 至 '+report.asOf+' 的交易日。';return;}
    if(!dates.includes(day)){note.textContent=day+' 没有交易日记录，可切换到上一或下一交易日。';return;}
    if(!archive||!account){note.textContent=day+' 的逐日行情或分段账户尚待核对。';return;}
    note.textContent=day+' 收盘选股 · '+account.label+'模拟账户。点击股票可核对信号日 K 线。';
    for(const rule of active){
      const section=node('section',null,'cycle-period');section.append(node('h4',rule.name));out.append(section);
      const signal=archive.rules?.[rule.id],record=account.rows.find(r=>r.id===rule.id)?.days?.[day];
      if(!signal||!Array.isArray(signal.codes)){section.append(node('p','当日信号资料待核。','ix-note'));continue;}
      if(!signal.codes.length){section.append(node('p','入选 0 只。'+(signal.reason||''),'ix-note'));continue;}
      const result=record?.hit===true?'命中日':record?.hit===false?'未命中日':record?.unfilled===signal.codes.length?'全部未成交':'尚未结算';
      section.append(node('p','入选 '+num(signal.codes.length)+' 只 · '+result+(Number.isFinite(record?.meanNetPct)?' · 当批等权扣费收益 '+pct(record.meanNetPct,true):'')+'。','ix-note'));
      const rows=signal.codes.map(code=>{
        const t=record?.trades?.find(v=>v.code===code);
        return [stockLink(day,rule.id,code,t),labels[t?.status]||'成交状态待核',t?.entryDate||'—',t?.exitDate||'—',pct(t?.netPct,true),t?.reason||'—'];
      });
      section.append(table(['股票 / 代码','状态','模拟买入日','模拟退出日','扣费收益','成交说明'],rows));
    }
  }
  function pickDay(day){
    if(!day)return;
    el('wpDate').value=day;
    const p=periods.get(el('wpPeriod').value),year=annual.find(y=>y.start<=day && day<=y.end);
    if(p && p.id!=='window' && year && year.id!==p.id){el('wpPeriod').value=year.id;renderScores();}
    save();renderDay();
  }
  function drawMethod(){
    const dest=el('wpMethod');dest.replaceChildren();
    for(const text of [report.universe,report.method,report.dataScope])if(typeof text==='string')dest.append(node('p',text));
    for(const rule of report.rules)dest.append(node('h4',rule.name),node('p',[rule.rule,rule.exit].filter(Boolean).join(' ')));
    for(const s of report.sources||[]){
      if(typeof s.url!=='string'||!s.url.startsWith('https://'))continue;
      const p=node('p'),a=node('a',s.name||'数据来源');a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);dest.append(p);
    }
  }
  function setup(data){
    if(!data.dates?.length||data.dates[0]<data.start||data.dates.at(-1)!==data.asOf||!data.rules?.length||!data.daily)throw Error('近五年数据范围不完整');
    const byYear=data.periods.filter(p=>/^\d{4}$/.test(p.id)).sort((a,b)=>b.start.localeCompare(a.start));
    if(!byYear.length||byYear[0].end!==data.asOf)throw Error('缺少最新年度分段');
    report=data;annual=byYear;periods=new Map(data.periods.map(p=>[p.id,p]));rules=new Map(data.rules.map(s=>[s.id,s]));dates=data.dates;
    const periodOptions=annual.map(p=>[p.id,p.label+' · '+p.start+' 至 '+p.end]);
    periodOptions.push(['years','逐年对比']);if(periods.has('window'))periodOptions.push(['window','连续五年账户']);
    options('wpPeriod',periodOptions);options('wpRule',[['','全部策略'],...report.rules.map(r=>[r.id,r.name])]);
    el('wpDate').min=report.start;el('wpDate').max=report.asOf;drawMethod();
    read('/api/index-strategy/candle-index.json').then(index=>{candles=new Set(index.codes);if(visible())renderDay();}).catch(()=>{});
  }
  async function show(){
    try{
      if(!report){
        el('wpLoad').hidden=false;el('wpLoad').textContent='正在读取近五年逐日回测…';el('wpRetry').hidden=true;
        el('winSummary').textContent='沪深主板 · 近五年逐日回测';
        if(!request)request=read('/api/all/window-payoff').then(setup).finally(()=>{request=null;});await request;
      }
      if(!visible())return;
      requested();renderScores();renderDay();
      el('winSummary').textContent=report.start+' 至 '+report.asOf+' · '+num(dates.length)+' 个交易日 · 沪深主板 '+num(report.rules.length)+' 套策略。各年度独立起算，可切换连续五年账户。';
      el('asof').textContent=report.asOf;el('wpContent').hidden=false;el('wpRetry').hidden=true;el('wpLoad').hidden=true;
    }catch(error){if(visible()){el('wpLoad').textContent='近五年盈亏比报告读取失败（'+error.message+'）。';el('wpRetry').hidden=false;}}
  }
  el('wpPeriod').onchange=()=>{
    const p=periods.get(el('wpPeriod').value),date=el('wpDate').value;
    if(p&&(date<p.start||date>p.end))el('wpDate').value=p.end;
    save();renderScores();renderDay();
  };
  el('wpRule').onchange=()=>{save();renderScores();renderDay();};
  el('wpDate').onchange=()=>{const d=el('wpDate').value;if(d)pickDay(d);else renderDay();};
  el('wpPrev').onclick=()=>pickDay(dates.filter(d=>d<el('wpDate').value).at(-1));
  el('wpNext').onclick=()=>pickDay(dates.find(d=>d>el('wpDate').value));
  el('wpLast').onclick=()=>pickDay(report.asOf);
  el('wpSignal').onclick=()=>pickDay(dates.filter(d=>d<=el('wpDate').value && currentRules().some(s=>report.daily[d]?.rules?.[s.id]?.codes?.length)).at(-1));
  el('wpCurves').ontoggle=()=>{if(report && el('wpCurves').open)renderCurves();};el('wpRetry').onclick=show;
  window.RollingPayoff={show};
})();
