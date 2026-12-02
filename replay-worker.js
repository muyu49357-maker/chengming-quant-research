'use strict';
importScripts('pages-runtime.js', 'validation.js');
let report;
function byYear(curve, closed) {
  const years=new Map();
  let previous=1;
  for(const {date,equity} of curve){
    const year=date.slice(0,4);
    if(!years.has(year))years.set(year,{year,start:previous,peak:previous,drawdown:0,count:0,wins:0});
    const s=years.get(year);
    s.net=equity/s.start-1;
    s.peak=Math.max(s.peak,equity);
    s.drawdown=Math.min(s.drawdown,equity/s.peak-1);
    previous=equity;
  }
  for(const lot of closed){
    const s=years.get(lot.end.slice(0,4));
    s.count++;if(lot.net>0)s.wins++;
  }
  return [...years.values()];
}
self.onmessage=async({data:request})=>{
  if(request.type==='day'){
    if(!report)return;
    self.postMessage({type:'day',date:request.date,id:request.id,rows:report.daily[request.date]?.[request.id]||[]});
    return;
  }
  if(request.type!=='load')return;
  try{
    const response=await pagesFetch('/api/validation/long');
    if(!response.ok)throw Error('行情读取失败 HTTP '+response.status);
    const bars=await response.json();
    if(bars.windowUnavailable)throw Error('该固定股票池没有窗口内可复核的区间。');
    report=bars.windowReport || Validation.runFresh(bars,{retainDaily:true,retainTrades:true});
    const results={};
    for(const s of report.strategies){
      const r=report.results[s.id];
      const {closed,positions,perDay,...summary}=r;
      results[s.id]={...summary,years:byYear(r.curve,closed)};
    }
    self.postMessage({type:'report',report:{dates:report.dates,strategies:report.strategies,benchmark:report.benchmark,results},market:{start:bars.start,end:bars.end,meta:bars.meta,stockCount:bars.stockCount??bars.stocks.length}});
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
