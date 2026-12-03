'use strict';
(() => {
  const pane=document.getElementById('heatChartPane'), el=id=>document.getElementById(id);
  const anchor=document.createComment('K线研究位置');
  pane.before(anchor);
  pane.innerHTML='<div class="cycle-heading"><div><h2 id="hcTitle">行情日 K 线</h2><p id="hcRange" class="ix-note"></p></div><div id="hcWindow" class="hc-controls" aria-label="显示交易日数"></div></div>'+
    '<div class="hc-bar"><label>标的 <select id="hcSymbol"></select></label><form id="hcSearch"><label>证券代码 <input id="hcInput" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="六位主板代码" required><button class="method-btn">查看</button></label></form>'+
    '<button type="button" id="hcReview" class="method-btn" hidden></button><button type="button" id="hcRetry" class="method-btn" hidden>重试行情</button></div>'+
    '<p id="hcQuote" role="status"></p><canvas id="hcPlot" tabindex="0" aria-label="日K线和成交量。用左右方向键逐日查看开高低收，手机可点按。"></canvas>'+
    '<p class="ix-note" id="hcMarkers"></p><p class="ix-note" id="hcSource"></p>';
  const modal=document.createElement('dialog');
  modal.className='hc-dialog ix-workspace';modal.setAttribute('aria-label','个股行情复盘');
  const close=document.createElement('button');close.type='button';close.className='method-btn';close.textContent='关闭 K 线';close.onclick=()=>modal.close();modal.append(close);document.body.append(modal);
  modal.addEventListener('close',()=>{anchor.after(pane);if(home) show(...home);});
  const palette={up:'#c33d40',down:'#187c66',flat:'#697183',signal:'#7152a4',entry:'#216294',exit:'#a05a0d'};
  const format=(n,dec=2)=>Number(n).toLocaleString('zh-CN',{minimumFractionDigits:dec,maximumFractionDigits:dec});
  const natural=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'');
  const symbols=new Map(), archived=new Map();
  let listing=null,metaTask=null,ticket=0,asOf='',selected={},data=[],home=null,focus=-1,review=false,count=60,lastSource='';
  function getMeta(){
    if(!metaTask) metaTask=pagesFetch('/api/index-strategy/candle-index.json').then(r=>{if(!r.ok) throw Error();return r.json();})
      .then(x=>listing=x).catch(e=>{metaTask=null;throw e;});
    return metaTask;
  }
  function reviewEnd(){
    const trade=selected.trade||{};
    return trade.exitDate||(trade.cancelled?trade.orderDate:trade.entryDate)||'';
  }
  function lastDay(){return review&&reviewEnd()?reviewEnd():asOf;}
  function key(s){return s.code+(s.strategy?'|'+s.strategy:'');}
  function validRows(values,start,end){
    const out=[], seen=new Set();
    for(const [day,o,h,l,c,v] of values){
      if(!natural(day)||day<start||day>end||seen.has(day)||![o,h,l,c,v].every(Number.isFinite)||l<=0||l>Math.min(o,c)||h<Math.max(o,c)||v<=0)continue;
      seen.add(day);out.push([day,o,h,l,c,v]);
    }
    return out.sort((a,b)=>a[0].localeCompare(b[0]));
  }
  function dateBefore(day,days){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-days);return d.toISOString().slice(0,10);}
  async function bars(code,day){
    const index=await getMeta(),end=day>index.end?index.end:day,start=[dateBefore(end,320),index.start].sort().at(-1);
    if(index.codes.includes(code)){
      if(!archived.has(code)) archived.set(code,pagesFetch('/api/index-strategy/candles/'+code+'.json').then(r=>{if(!r.ok)throw Error();return r.json();}));
      try {
        const file=await archived.get(code);
        if(file.code!==code)throw Error();
        const rows=validRows(file.bars,start,end);
        if(rows.length)return {rows,source:file.source};
      } catch {archived.delete(code);}
    }
    const symbol=code==='hs300'?'sh000300':(code.startsWith('6')?'sh':'sz')+code;
    const url='https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='+symbol+',day,'+start+','+end+',320,';
    const response=await pagesFetch(url,{signal:AbortSignal.timeout(14000)});
    if(!response.ok)throw Error();
    const j=await response.json(),item=j.data?.[symbol];
    if(String(j.code)!=='0'||!Array.isArray(item?.day))throw Error();
    return {source:'腾讯证券',rows:validRows(item.day.map(b=>[b[0],+b[1],+b[3],+b[4],+b[2],+b[5]]),start,end)};
  }
  function updateSelect(){el('hcSymbol').replaceChildren(...[...symbols.values()].map(s=>new Option(s.name+(s.code==='hs300'?'':' · '+s.code)+(s.rule?' · '+s.rule:''),key(s))));el('hcSymbol').value=key(selected);}
  function show(day,stocks=[],chosen){
    asOf=day;symbols.clear();symbols.set('hs300',{code:'hs300',name:'沪深 300'});
    for(const s of stocks)if(/^(60|00)\d{4}$/.test(s.code))symbols.set(key(s),s);
    selected=symbols.get(chosen)||symbols.get('hs300');review=false;updateSelect();loadBars();
  }
  async function loadBars(){
    const seq=++ticket;
    data=[];focus=-1;
    const end=lastDay();const trade=selected.trade||{};
    el('hcTitle').textContent=selected.name+' · 日 K 线';
    el('hcReview').hidden=!(natural(reviewEnd()) && reviewEnd()>asOf);
    el('hcReview').textContent=review?'回到信号日':'复盘至'+(trade.cancelled?'撤单日 ':/退市/.test(trade.reason||'')?'退市结算 ':trade.exitDate?'平仓 ':'建仓 ')+(reviewEnd()||'');
    el('hcRange').textContent=(selected.breakObservation?'原高标断板观察 · 截至断板日':review?(trade.cancelled?'未成交委托复盘':trade.exitDate?'平仓复盘':'建仓复盘'):'截至所选日期')+'　'+end;
    el('hcQuote').textContent='正在读取日线…';el('hcSource').textContent='';el('hcMarkers').textContent='';el('hcRetry').hidden=true;
    draw();
    try{
      const res=await bars(selected.code,end);if(seq!==ticket)return;
      data=res.rows;lastSource=res.source;
      if(!data.length){el('hcQuote').textContent='该标的在当前区间没有已核实的成交日线。';return;}
      paint();
    }catch{if(seq===ticket){el('hcQuote').textContent='当前行情源读取失败，可重试或切换标的。';el('hcRetry').hidden=false;}}
  }
  function marks(){
    if(natural(selected.breakObservation))return [[selected.breakObservation,'原高标断板观察','#586174']];
    if(!selected.signal)return [];
    const t=selected.trade||{};
    return [[selected.signal,'信号',palette.signal],[t.entryDate,'买入',palette.entry],[t.cancelled?t.orderDate:null,'撤单','#586174'],[t.exitDate,/退市/.test(t.reason||'')?'退市结算':'平仓',palette.exit]].filter(m=>natural(m[0])&&m[0]<=lastDay());
  }
  function paint(){
    const bars=data.slice(-count);
    if(!bars.length)return;
    if(focus<0||focus>=bars.length)focus=bars.length-1;
    const [d,o,h,l,c,v]=bars[focus];
    el('hcQuote').textContent=d+'　开 '+format(o)+'　高 '+format(h)+'　低 '+format(l)+'　收 '+format(c)+'　量 '+format(v/10000,2)+' 万手';
    const legends=[['上涨',palette.up],['下跌',palette.down],...marks().map(m=>[m[1]+' '+m[0],m[2]])];
    el('hcMarkers').replaceChildren(...legends.map(([label,color])=>{const s=document.createElement('span');s.className='hc-mark';const i=document.createElement('i');i.style.background=color;s.append(i,document.createTextNode(label));return s;}));
    const trade=selected.trade||{};
    const note=!review?'':trade.cancelled?(trade.open!=null&&trade.limit!=null?' 次日开盘 '+format(+trade.open)+' 元，委托上限 '+format(+trade.limit)+' 元，未成交。':' 本笔委托未成交。'):
      (trade.exitDate?' 本笔扣费收益 '+(trade.netPct!=null&&trade.netPct!==''&&Number.isFinite(Number(trade.netPct))?format(Number(trade.netPct))+'%':trade.quoteGap?'含报价缺口，待核':'待核')+'。':' 截至归档仍未平仓。')+
       (/退市/.test(trade.reason||'')?trade.reason+'，结算日无成交 K 线。':'');
    el('hcSource').textContent=lastSource+' · '+(selected.code==='hs300'?'指数点位':'不复权价格（元）')+' · 下栏为成交量。显示 '+bars.length+' 个成交日，'+bars[0][0]+' 至 '+bars.at(-1)[0]+'。'+note;
    draw();
  }
  function draw(){
    const canvas=el('hcPlot'),w=Math.round(canvas.clientWidth),h=Math.round(canvas.clientHeight);
    if(w<10||h<10)return;
    const dpr=Math.min(devicePixelRatio||1,3);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    const g=canvas.getContext('2d');if(!g)return;
    g.scale(dpr,dpr);g.font='11px system-ui, sans-serif';
    const a=data.slice(-count);if(!a.length)return;
    const left=5,right=w-56,top=24,foot=h-22,priceH=(h-68)*.74,volumeTop=top+priceH+14,step=(right-left)/a.length;
    const low=Math.min(...a.map(x=>x[3])),high=Math.max(...a.map(x=>x[2])),margin=Math.max((high-low)*.07,high*.001,.011);
    const min=low-margin,max=high+margin,vol=Math.max(...a.map(x=>x[5]),1),y=p=>top+(max-p)/(max-min)*priceH;
    for(let i=0;i<=4;i++){
      const py=top+priceH*i/4;
      g.strokeStyle='#e8e5ed';g.beginPath();g.moveTo(left,py);g.lineTo(right,py);g.stroke();g.fillStyle='#675f77';g.fillText((max-(max-min)*i/4).toFixed(2),right+4,py+3);
    }
    const markers=marks();
    a.forEach(([day,o,h,l,c,v],i)=>{
      const x=left+(i+.5)*step,bw=Math.max(1,step*.63),color=c>o?palette.up:c<o?palette.down:palette.flat;
      g.strokeStyle=color;g.fillStyle=color;g.beginPath();g.moveTo(x,y(h));g.lineTo(x,y(l));g.stroke();
      g.fillRect(x-bw/2,Math.min(y(o),y(c)),bw,Math.max(1,Math.abs(y(o)-y(c))));
      const vh=(foot-volumeTop)*v/vol;g.globalAlpha=.72;g.fillRect(x-bw/2,foot-vh,bw,vh);g.globalAlpha=1;
      markers.filter(m=>m[0]===day).forEach(([,label,col],j)=>{
        const my=9+j*8;g.fillStyle=col;g.beginPath();g.arc(x,my,3,0,2*Math.PI);g.fill();
        g.setLineDash([2,3]);g.strokeStyle=col;g.beginPath();g.moveTo(x,my+3);g.lineTo(x,y(h)-2);g.stroke();g.setLineDash([]);
      });
    });
    if(focus>=0){const x=left+(Math.min(focus,a.length-1)+.5)*step;g.strokeStyle='#6f667d';g.setLineDash([3,4]);g.beginPath();g.moveTo(x,top);g.lineTo(x,foot);g.stroke();g.setLineDash([]);}
    g.fillStyle='#675f77';g.fillText('成交量',right+4,volumeTop+4);g.fillText(a[0][0],left,foot+16);g.textAlign='right';g.fillText(a.at(-1)[0],right,foot+16);
  }
  function pickEvent(ev){
    const rect=el('hcPlot').getBoundingClientRect(),n=Math.min(data.length,count);if(!n)return;
    focus=Math.max(0,Math.min(n-1,Math.floor((ev.clientX-rect.left-5)/(rect.width-61)*n)));paint();
  }
  el('hcPlot').addEventListener('pointerdown',pickEvent);
  el('hcPlot').addEventListener('pointermove',e=>{if(e.pointerType==='mouse'||e.buttons)pickEvent(e);});
  el('hcPlot').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key)||!data.length)return;e.preventDefault();focus=Math.min(Math.min(count,data.length)-1,Math.max(0,focus+(e.key==='ArrowLeft'?-1:1)));paint();});
  for(const n of [20,60,120]){
    const b=document.createElement('button');b.type='button';b.textContent=n+' 日';b.setAttribute('aria-pressed',String(count===n));b.onclick=()=>{count=n;focus=-1;[...b.parentElement.children].forEach(s=>s.setAttribute('aria-pressed',String(s===b)));paint();};el('hcWindow').append(b);
  }
  el('hcSearch').onsubmit=e=>{e.preventDefault();const code=el('hcInput').value.trim();if(!/^(00|60)\d{4}$/.test(code)){el('hcInput').setCustomValidity('请输入 00 或 60 开头的沪深主板代码');el('hcInput').reportValidity();return;}
    selected=[...symbols.values()].find(s=>s.code===code)||{code,name:code};symbols.set(key(selected),selected);review=false;updateSelect();loadBars();};
  el('hcInput').oninput=()=>el('hcInput').setCustomValidity('');
  el('hcSymbol').onchange=()=>{selected=symbols.get(el('hcSymbol').value);review=false;loadBars();};
  el('hcReview').onclick=()=>{review=!review;loadBars();};el('hcRetry').onclick=loadBars;
  new ResizeObserver(draw).observe(el('hcPlot'));
  function trigger(code,name,day,isSignal=true,entry='',exit=''){
    const button=document.createElement('button');button.type='button';button.className='heat-stock';button.textContent='K 线';
    button.setAttribute('aria-label','查看'+name+'日K线');
    Object.assign(button.dataset,{kCode:code,kName:name,kDay:day,kEntry:entry||'',kExit:exit||'',kSignal:isSignal?'1':'0'});
    return button;
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-k-code]');
    if(!b || !/^(60|00)\d{4}$/.test(b.dataset.kCode))return;
    const d=b.dataset;
    window.researchCandles.open(d.kDay,{code:d.kCode,name:d.kName,signal:d.kSignal==='1'?d.kDay:null,trade:{entryDate:d.kEntry,exitDate:d.kExit}});
  });
  window.researchCandles={
    button:trigger, markup:(...args)=>trigger(...args).outerHTML,
    set(day,stocks,chosen){home=[day,stocks,chosen];if(!modal.open)show(...home);},
    select(id){if(symbols.has(id)){selected=symbols.get(id);review=false;updateSelect();loadBars();pane.scrollIntoView({block:'center'});}},
    openCandidate(day,c,rule){
      const t=c.trade||{},entered=natural(t.entryDate)&&(t.entryShares==null||Number(t.entryShares)>0)&&!['unfilled','pending','unverified'].includes(t.status);
      const trade={entryDate:entered?t.entryDate:null,exitDate:entered&&['closed','closedUnverified'].includes(t.status)&&natural(t.exitDate)?t.exitDate:null,
        netPct:t.status==='closed'&&Number.isFinite(t.netPct)?t.netPct:null,reason:t.reason,quoteGap:t.status==='closedUnverified',
        open:t.entryOpenRaw,limit:t.entryLimitRaw,cancelled:t.status==='unfilled'&&natural(t.orderDate),orderDate:t.orderDate};
      this.open(day,{code:c.code,name:c.name||c.code,strategy:c.strategy,rule,signal:day,trade});
    },
    open(day,stock){if(!natural(day))return;modal.append(pane);if(!modal.open)modal.showModal();show(day,[stock],key(stock));}
  };
})();
