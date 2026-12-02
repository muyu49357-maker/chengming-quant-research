'use strict';
(() => {
  const el=id=>document.getElementById(id),box=el('dvCurve'),canvas=el('dqPlot'),seek=el('dqDate');
  const fmt=(n,k=2)=>Number.isFinite(n)?n.toLocaleString('zh-CN',{minimumFractionDigits:k,maximumFractionDigits:k}):'—';
  const pct=(n,plus=false)=>Number.isFinite(n)?(plus&&n>0?'+':'')+fmt(n)+'%':'—';
  const num=s=>s===''?null:Number(s);
  let report,periods=[],accountsTask,indexTask,active,focus=0,ticket=0;
  function options(node,items){node.replaceChildren(...items.map(([v,l])=>new Option(l,v)));}
  function parse(csv) {
    const lines=csv.trimEnd().replace(/^\uFEFF/,'').split(/\r?\n/),header=lines.shift().split(',');
    const keys=['period','strategy','date','equity','drawdownPct','holdingsValue'].map(n=>header.indexOf(n));
    if(keys.includes(-1))throw Error('净值 CSV 缺少必要字段');
    const groups=new Map();
    // The equity ledger contains machine identifiers, ISO dates and numeric fields only.
    for(const line of lines){
      const fields=line.split(','),[p,s,date,nav,dd,value]=keys.map(i=>fields[i]);
      if(!p||!s||!/^\d{4}-\d\d-\d\d$/.test(date))throw Error('净值记录无法识别');
      const key=p+'|'+s,rows=groups.get(key)||[],prev=rows.at(-1);
      const row={date,nav:num(nav),dd:num(dd),holdings:num(value)};
      if((prev&&prev.date>=date)||[row.nav,row.dd,row.holdings].some(n=>n!==null&&(!Number.isFinite(n)||n<0)))throw Error('净值日期或金额不符');
      rows.push(row);groups.set(key,rows);
    }
    return groups;
  }
  async function ledger(){
    if(!accountsTask)accountsTask=(async()=>{
      let csv;
      if(typeof DecompressionStream==='function'){
        const r=await pagesFetch('/api/index-strategy/diverse-equity.csv.gz',{cache:'no-cache'});
        if(!r.ok)throw Error('净值归档 HTTP '+r.status);
        const bytes=new Uint8Array(await r.arrayBuffer());
        csv=bytes[0]===31&&bytes[1]===139?await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text():
          new TextDecoder().decode(bytes);
      }else{
        const r=await pagesFetch('/api/index-strategy/diverse-equity.csv',{cache:'no-cache'});
        if(!r.ok)throw Error('净值 CSV HTTP '+r.status);
        csv=await r.text();
      }
      return parse(csv);
    })().catch(error=>{accountsTask=null;throw error;});
    return accountsTask;
  }
  async function benchmark(){
    if(!indexTask)indexTask=pagesFetch('/api/index-strategy/candles/hs300.json',{cache:'no-cache'}).then(async r=>{
      if(!r.ok)throw Error('指数日线暂不可读');
      const x=await r.json();if(x.code!=='hs300')throw Error('指数代码不符');
      return new Map(x.bars.filter(v=>Number.isFinite(v[4])&&v[4]>0).map(v=>[v[0],v[4]]));
    }).catch(error=>{indexTask=null;throw error;});
    return indexTask;
  }
  function assess(rows,h) {
    const start=rows[0].nav;
    if(!(start>0)||rows.some(v=>v.nav===null||v.dd===null))return null;
    let high=start,peak=0,loss=0,peakAt=null,troughAt=null;
    for(let i=0;i<rows.length;i++){
      const r=rows[i];
      if(r.nav>=high){high=r.nav;peak=i;}
      const dd=100*(1-r.nav/high);
      if(Math.abs(dd-r.dd)>.0001)throw Error('逐日回撤与净值不符');
      if(dd>loss+1e-9){loss=dd;peakAt=peak;troughAt=i;}
    }
    const net=100*(rows.at(-1).nav/start-1);
    if(!Number.isFinite(h.netReturn)||!Number.isFinite(h.maxDrawdown)||Math.abs(net-h.netReturn)>.0001||Math.abs(loss-h.maxDrawdown)>.0001)
      throw Error('当前报告和净值归档版本不一致');
    return {start,net,loss,peakAt,troughAt};
  }
  function point(i){
    if(!active)return;
    focus=Math.max(0,Math.min(active.rows.length-1,i));const r=active.rows[focus];
    seek.value=String(focus);seek.setAttribute('aria-valuetext',r.date);
    el('dqPoint').textContent=r.date+'　账户 '+fmt(r.nav/10000)+' 万元　单位净值 '+fmt(r.nav/active.start,4)+
      '　累计扣费收益 '+pct(100*(r.nav/active.start-1),true)+'　收盘回撤 '+pct(r.dd)+
      (active.index?'　沪深 300 '+pct(100*(active.index[focus]-1),true):'');
    draw();
  }
  function figures(a){
    const defs=[['期末扣费收益',pct(a.net,true)],['最大回撤',pct(a.loss)],['回撤前峰日',a.peakAt],['最大回撤谷日',a.troughAt]];
    el('dqFigures').replaceChildren(...defs.map(([key,v],i)=>{
      const d=document.createElement('div'),label=document.createElement('span'),value=document.createElement('strong');
      label.textContent=key;d.append(label,value);
      if(i<2)value.textContent=v;
      else if(v===null)value.textContent='无回撤';
      else{const b=document.createElement('button');b.type='button';b.textContent=a.rows[v].date;b.onclick=()=>point(v);value.append(b);}
      return d;
    }));
  }
  function draw(){
    if(!box.open||!active||el('dqContent').hidden||!canvas.clientWidth)return;
    const a=active,{rows}=a,w=canvas.clientWidth,h=canvas.clientHeight,r=Math.min(2,window.devicePixelRatio||1);
    const cw=Math.round(w*r),ch=Math.round(h*r);if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
    const c=canvas.getContext('2d');c.setTransform(r,0,0,r,0,0);c.clearRect(0,0,w,h);
    const left=49,right=w-12,top=29,bottom=Math.floor(h*.52),dtop=bottom+36,dbot=h-26,n=rows.length;
    const norm=rows.map(v=>v.nav/a.start),span=a.index?norm.concat(a.index):norm;
    let low=Math.min(1,...span),high=Math.max(1,...span);const pad=Math.max((high-low)*.07,.008);low-=pad;high+=pad;
    const maxDD=Math.max(1,a.loss*1.08),x=i=>left+i*(right-left)/Math.max(1,n-1);
    const navY=v=>bottom-(v-low)/(high-low)*(bottom-top),ddY=v=>dtop+v/maxDD*(dbot-dtop);
    c.font='11px system-ui,sans-serif';
    function line(x1,y1,x2,y2,color){c.strokeStyle=color;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();}
    function label(s,px,py,align='left',color='#555262'){c.fillStyle=color;c.textAlign=align;c.fillText(s,px,py);}
    for(const y of [low,(low+high)/2,high]){line(left,navY(y),right,navY(y),'#e6e4ec');label(fmt(y,2),left-7,navY(y)+4,'right');}
    for(const d of [0,maxDD]){line(left,ddY(d),right,ddY(d),'#e6e4ec');label(fmt(d,1)+'%',left-7,ddY(d)+3,'right');}
    function series(values,y,color,dashes=[]){c.strokeStyle=color;c.lineWidth=1.8;c.setLineDash(dashes);c.beginPath();values.forEach((v,i)=>i?c.lineTo(x(i),y(v)):c.moveTo(x(i),y(v)));c.stroke();c.setLineDash([]);c.lineWidth=1;}
    label('账户单位净值',left,15,'left','#533d8e');if(a.index)label('沪深 300（虚线）',right,15,'right','#16676b');
    label('收盘回撤',left,bottom+24,'left','#8b502b');
    series(norm,navY,'#674ca3');if(a.index)series(a.index,navY,'#218087',[5,3]);
    c.beginPath();c.moveTo(x(0),dtop);rows.forEach((v,i)=>c.lineTo(x(i),ddY(v.dd)));c.lineTo(x(n-1),dtop);c.closePath();c.fillStyle='rgba(174,105,51,.12)';c.fill();
    series(rows.map(v=>v.dd),ddY,'#99562e');
    c.setLineDash([3,3]);line(x(focus),top,x(focus),dbot,'#8f849e');c.setLineDash([]);
    for(const [px,py,col] of [[x(focus),navY(norm[focus]),'#674ca3'],[x(focus),ddY(rows[focus].dd),'#99562e']]){
      c.beginPath();c.arc(px,py,3.5,0,Math.PI*2);c.fillStyle=col;c.fill();
    }
    label(rows[0].date,left,h-8);label(rows.at(-1).date,right,h-8,'right');
  }
  function noData(message,retry=false){
    active=null;el('dqContent').hidden=true;el('dqStatus').textContent=message;el('dqRetry').hidden=!retry;
  }
  async function render(){
    if(!box.open||!report)return;
    const p=periods.find(x=>x.id===el('dqAccount').value),sid=el('dqRule').value,token=++ticket;
    const h=p?.stats?.[sid],key=(p?.id==='securityForward'?'forwardSecurity':p?.id)+'|'+sid;
    if(!h){noData('该策略在这个账户没有已归档的估值。');return;}
    noData('正在读取逐日账户估值…');
    try{
      const groups=await ledger();if(token!==ticket||!box.open)return;
      const rows=groups.get(key);
      if(!rows?.length){noData('该账户没有逐日估值记录。');return;}
      if((p.sessions&&p.sessions!==rows.length)||rows[0].date!==p.start||rows.at(-1).date!==p.end)throw Error('账户日期与报告版本不一致');
      const meta=assess(rows,h);if(!meta){noData('这段行情缺少可核实的账户估值，无法绘制收益和回撤。');return;}
      const a={...meta,rows,index:null};
      let scope=rows[0].date+' 至 '+rows.at(-1).date+'，共 '+fmt(rows.length,0)+' 个交易日，期初账户 '+fmt(a.start/10000,0)+' 万元。';
      if(h.filled===0 && rows.every(v=>v.holdings===0))scope+='本段全程空仓，每日按现金估值。';
      if(h.missingDays>0)scope+='该策略有 '+fmt(h.missingDays,0)+' 天选股资料不完整。';
      if(el('dqBenchmark').checked){
        try{const values=await benchmark();if(token!==ticket||!box.open)return;
          if(rows.every(v=>values.has(v.date))){a.index=rows.map(v=>values.get(v.date)/values.get(rows[0].date));scope+='沪深 300 按相同交易日的归档收盘价归一，期初为 1，期末涨跌 '+pct(100*(a.index.at(-1)-1),true)+'。';}
          else scope+='沪深 300 缺少同期完整日线，基准留空。';
        }catch{scope+='沪深 300 日线暂不可读。';}
      }
      if(token!==ticket||!box.open)return;
      active=a;el('dqStatus').textContent='';el('dqContent').hidden=false;el('dqScope').textContent=scope;
      seek.max=String(rows.length-1);figures(a);point(rows.length-1);
    }catch(e){if(token===ticket && box.open)noData('曲线暂不可读（'+e.message+'）。',true);}
  }
  seek.oninput=()=>point(Number(seek.value));
  canvas.addEventListener('keydown',e=>{
    if(!active)return;const to={ArrowLeft:focus-1,ArrowRight:focus+1,Home:0,End:active.rows.length-1}[e.key];
    if(to!==undefined){e.preventDefault();point(to);}
  });
  function touch(e){
    if(!active)return;const rect=canvas.getBoundingClientRect();
    point(Math.round((e.clientX-rect.left-49)/(rect.width-61)*(active.rows.length-1)));
  }
  canvas.addEventListener('pointerdown',touch);canvas.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'||e.buttons===1)touch(e);});
  box.ontoggle=()=>{if(box.open)render();else ticket++;};
  el('dqAccount').onchange=render;el('dqRule').onchange=render;el('dqBenchmark').onchange=render;el('dqRetry').onclick=render;
  new ResizeObserver(draw).observe(canvas);
  let linked='';
  window.diverseEquity={
    setup(doc,all){report=doc;periods=all;options(el('dqAccount'),all.map(p=>[p.id,p.label]));options(el('dqRule'),doc.strategies.map(s=>[s.id,s.name]));
      el('dqRule').value=doc.selection?.selected?.[0]||doc.strategies[0].id;},
    sync(account,strategy){if(!report)return;const k=account+'|'+strategy;if(k===linked)return;linked=k;
      el('dqAccount').disabled=Boolean(account);el('dqRule').disabled=Boolean(strategy);
      if(account)el('dqAccount').value=account;if(strategy)el('dqRule').value=strategy;
      render();}
  };
})();
