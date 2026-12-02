'use strict';
(() => {
  const box=document.getElementById('dvCostBox');
  if(!box)return;
  const get=id=>document.getElementById(id);
  const periods={holdout:'跨年连续留出',holdout2025:'2025 年独立账户',holdout2026:'2026 年独立账户',securityHoldout:'时间与证券双隔离'};
  const strategyName=id=>Array.from(get('dvStrategy').options).find(o=>o.value===id)?.textContent||id;
  const number=(v,n=2)=>Number.isFinite(v)?v.toFixed(n):'—';
  const percent=v=>Number.isFinite(v)?number(v)+'%':'—';
  let data,request;
  function cell(row,tag,value) {
    const e=document.createElement(tag);e.textContent=value;row.append(e);return e;
  }
  function show() {
    if(!data)return;
    const p=data.periods.find(r=>r.id===get('dvCostPeriod').value);
    const target=get('dvCostRows');target.replaceChildren();
    if(!p){get('dvCostStatus').textContent='所选留出区间已超出当前公开窗口。';return;}
    get('dvCostStatus').textContent=p.start+' 至 '+p.end+' · '+p.sessions+' 个交易日。只对事前预选策略提高单边摩擦，佣金及印花税沿用原费率。';
    for(const sid of data.selected){
      const pair=p.stats[sid];if(!pair)continue;
      const article=document.createElement('article');
      cell(article,'h4',strategyName(sid));
      const table=document.createElement('table');table.setAttribute('aria-label',strategyName(sid)+' 成本压力对比');
      const header=table.createTHead().insertRow();
      for(const h of ['单边摩擦',data.baseFrictionPct+'%',data.stressFrictionPct+'%'])cell(header,'th',h).scope='col';
      const body=table.createTBody();
      const fields=[['扣费收益',v=>percent(v.netReturn)],['最大回撤',v=>percent(v.maxDrawdown)],['出手胜率',v=>percent(v.winRate)],
        ['盈亏比',v=>number(v.payoff)],['已平仓',v=>number(v.closed,0)],['日期命中率',v=>percent(v.dateHitRate)],['命中日 / 已结日',v=>v.hitDays+' / '+v.settledDays]];
      for(const [label,format] of fields){
        const r=body.insertRow();cell(r,'th',label).scope='row';cell(r,'td',format(pair.base));cell(r,'td',format(pair.stress));
      }
      article.append(table);target.append(article);
    }
  }
  async function open() {
    if(!box.open)return;
    if(!data) {
      get('dvCostStatus').textContent='正在读取成本压力测试…';
      request??=pagesFetch('/api/index-strategy/diverse-costs.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error(r.status);return r.json();});
      try{data=await request;}catch{request=null;get('dvCostStatus').textContent='暂时无法读取成本测试，收起后重新展开即可重试。';return;}
      const present=new Set(data.periods.map(v=>v.id));
      get('dvCostPeriod').replaceChildren(...Object.entries(periods).filter(([id])=>present.has(id)).map(([id,label])=>new Option(label,id)));
    }
    const id=get('dvPeriod').value;if(data.periods.some(p=>p.id===id))get('dvCostPeriod').value=id;
    show();
  }
  box.addEventListener('toggle',open);
  get('dvCostPeriod').addEventListener('change',show);
  get('dvPeriod').addEventListener('change',()=>{if(!box.open||!data)return;const id=get('dvPeriod').value;if(data.periods.some(p=>p.id===id)){get('dvCostPeriod').value=id;show();}});
})();
