'use strict';
(() => {
  const panel = document.getElementById('intradayPanel'), details = document.getElementById('intradayDetails');
  const ui = Object.fromEntries([...panel.querySelectorAll('[id^=live]')].map(e=>[e.id.slice(4),e]));
  let snapshot, page=0, busy=false;
  const size=30;
  const num=(v,p=2)=>Number.isFinite(v)?v.toLocaleString('zh-CN',{minimumFractionDigits:p,maximumFractionDigits:p}):'—';
  const percent=v=>Number.isFinite(v)?(v>0?'+':'')+num(v)+'%':'—';
  const time=value=>value?value.slice(0,19).replace('T',' '):'—';
  function render() {
    const rows=snapshot?.rows || [];
    const min=ui.Min.value===''?null:ui.Min.valueAsNumber, amount=ui.Amount.value===''?null:ui.Amount.valueAsNumber;
    const rel=ui.Relative.value, key=ui.Sort.value, q=ui.Search.value.trim().toLowerCase();
    const invalid=ui.Min.validity.badInput || ui.Amount.validity.badInput || amount<0;
    const picks=invalid?[]:rows.filter(r=>(min==null || Number.isFinite(r.change) && r.change>=min)
      && (amount==null || Number.isFinite(r.amount) && r.amount>=amount*1e8)
      && (rel==='all' || Number.isFinite(r.excess) && (rel==='above'?r.excess>0:r.excess<0))
      && (!ui.Exchange.value || r.exchange===ui.Exchange.value)
      && (!q || (r.code+' '+r.name).toLowerCase().includes(q)));
    picks.sort((a,b)=>(b[key]??-Infinity)-(a[key]??-Infinity) || a.code.localeCompare(b.code));
    page=Math.min(page,Math.max(0,Math.ceil(picks.length/size)-1));
    const start=page*size, end=Math.min(start+size,picks.length);
    ui.Count.textContent=invalid?'请输入有效数字，成交额下限须大于等于零。'
      :snapshot?'符合盘口条件 '+num(picks.length,0)+' 只 · 主板有效报价 '+num(rows.length,0)+' 只':'';
    const frag=document.createDocumentFragment();
    for(const r of picks.slice(start,end)) {
      const tr=document.createElement('tr');
      const cells=[r.name,time(r.quoteTime),num(r.price),percent(r.change),percent(r.excess),num(Number.isFinite(r.amount)?r.amount/1e8:null),num(r.volumeRatio)];
      for(const [i,v] of cells.entries()){
        const td=document.createElement('td'); td.textContent=v;
        if(i===0){const code=document.createElement('small');code.textContent=r.code;td.append(code);}
        if(i===3 || i===4){const value=i===3?r.change:r.excess;td.className=value>0?'pos':value<0?'neg':'';}
        tr.append(td);
      }
      frag.append(tr);
    }
    ui.Rows.replaceChildren(frag);
    ui.Prev.disabled=!page;ui.Next.disabled=end>=picks.length;
    ui.Page.textContent=picks.length?num(start+1,0)+'–'+num(end,0)+' / '+num(picks.length,0):'';
  }
  async function load(refresh=false){
    if(busy)return;busy=true;ui.Refresh.disabled=true;
    ui.Meta.textContent=refresh?'正在重新读取已发布的沪深北报价…':'正在读取最近一次盘口快照…';
    try{
      const res=await pagesFetch('/api/all/intraday',{cache:'no-store'});
      const data=await res.json();
      if(!res.ok || !Array.isArray(data.rows))throw Error(data.error||'行情源未返回可用报价');
      snapshot={...data,rows:data.rows.filter(Quant.isMainBoard)};page=0;
      ui.Market.textContent=(data.stale?'旧快照 · ':'')+data.sessionLabel+' · '+time(data.asOf)+' 北京时间';
      let meta=data.source+' · 主板有效报价 '+num(snapshot.rows.length,0)+' 只 · 全 A 报价覆盖 '+num(data.covered,0)+' / '+num(data.universe,0)+' 只';
      if(data.index)meta+=' · 沪深 300 '+percent(data.index.change)+'（'+time(data.index.quoteTime)+'）';
      else meta+=' · 沪深 300 同期报价缺失';
      ui.Meta.textContent=meta+'。'+(data.warning||'');
    }catch(e){
      ui.Market.textContent=snapshot?'保留上次盘口 · '+time(snapshot.asOf):'暂无可用盘口';
      ui.Meta.textContent=e.message+'。可点「重新读取盘口快照」重试。';
    }finally{busy=false;ui.Refresh.disabled=false;render();}
  }
  for(const control of [ui.Min,ui.Amount,ui.Relative,ui.Exchange,ui.Sort,ui.Search])control.oninput=()=>{page=0;render();};
  ui.Prev.onclick=()=>{page--;render();};ui.Next.onclick=()=>{page++;render();};ui.Refresh.onclick=()=>load(true);
  details.ontoggle=()=>{if(details.open&&!snapshot)load();};
  function visibility(){panel.hidden=location.hash!=='#daily';}
  addEventListener('research-view',visibility);addEventListener('hashchange',visibility);visibility();
  if(new URLSearchParams(location.search).get('panel')==='live')details.open=true;
})();
