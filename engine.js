/* Event-based, cash-limited paper portfolio. Prices are never sent to a broker. */
(function (root) {
  const freezeDate = '2026-09-08';
  function isMainBoard({code, exchange, market}) {
    if (typeof code !== 'string') return false;
    const venue=exchange || market;
    return ((!venue || venue === 'SH') && /^(600|601|603|605)\d{3}$/.test(code)) ||
      ((!venue || venue === 'SZ') && /^(000|001|002|003)\d{3}$/.test(code));
  }
  function matches(event, rule) {
    return rule === 'base' || (event.highDistance <= 1 && event.change <= 8);
  }
  function rank(events, rule) {
    return events.filter(e => isMainBoard(e) && matches(e, rule)).sort((a,b) => a.highDistance-b.highDistance || b.volumeRatio-a.volumeRatio || a.code.localeCompare(b.code));
  }
  function simulate(data, options) {
    const {rule, windowSize, hold, cost, forward} = options;
    const dates = data.dates.filter(d => !forward || d > freezeDate).slice(-windowSize);
    const byDate = new Map(), benchmark = new Map(data.benchmark.map(b=>[b.date,b.close]));
    for (const e of data.events) {
      if (!byDate.has(e.signalDate)) byDate.set(e.signalDate,[]);
      byDate.get(e.signalDate).push(e);
    }
    let cash=1, peak=1, drawdown=0, skipped=0, pending=[];
    const positions=[], closed=[], curve=[];
    const fee=cost/20000; // Round-trip basis points split equally across both sides.
    const baseIndex=dates.length ? benchmark.get(dates[0]) : null;
    dates.forEach((date,i)=>{
      for (const {e,budget} of pending) {
        if (e.unbuyable || e.entryDate!==date || !e.path.some(p=>p.date===date)) { skipped++; continue; }
        const value=budget/(1+fee);
        cash-=budget;
        positions.push({e,start:date,budget,value,last:date,days:0});
      }
      pending=[];
      for (let j=positions.length-1;j>=0;j--) {
        const p=positions[j], bar=p.e.path.find(b=>b.date===date);
        if (!bar) continue;
        p.value*=1+bar.return/100;
        p.last=date; p.days=bar.day;
        if (bar.day>=hold) {
          const proceeds=p.value*(1-fee);
          cash+=proceeds;
          closed.push({...p,end:date,net:proceeds/p.budget-1});
          positions.splice(j,1);
        }
      }
      const equity=cash+positions.reduce((sum,p)=>sum+p.value,0);
      peak=Math.max(peak,equity);
      drawdown=Math.min(drawdown,equity/peak-1);
      curve.push({date,equity,benchmark:baseIndex && benchmark.has(date) ? benchmark.get(date)/baseIndex : null});
      if (i%hold===0 && i+1<dates.length && !positions.length) {
        const picks=rank(byDate.get(date)||[],rule).slice(0,5);
        pending=picks.map(e=>({e,budget:cash/5}));
      }
    });
    const wins=closed.filter(p=>p.net>0).length;
    return {curve,closed,positions,wins,skipped,cash,drawdown,win:closed.length?wins/closed.length:null,net:curve.length?curve.at(-1).equity-1:null};
  }

  function parseRows(text) {
    const rows=[]; let row=[], cell='', quoted=false;
    text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(c==='"'){
        if(quoted && text[i+1]==='"'){cell+='"';i++;}
        else quoted=!quoted;
      } else if(!quoted && (c===',' || c==='\n')){
        row.push(cell.trim());cell='';
        if(c==='\n'){if(row.some(Boolean))rows.push(row);row=[];}
      } else cell+=c;
    }
    if(quoted)throw Error('CSV 引号未闭合');
    row.push(cell.trim());if(row.some(Boolean))rows.push(row);
    return rows;
  }
  function importDaily(text) {
    const [header,...rows]=parseRows(text);
    const keys=['date','code','name','open','high','low','close','volume'];
    const cols=keys.map(k=>(header||[]).indexOf(k));
    if(cols.includes(-1))throw Error('缺少必需列，请按页面所示表头导出 CSV');
    const groups=new Map(), dateSet=new Set(), seen=new Set();
    rows.forEach((row,i)=>{
      const [date,code,name,...cells]=cols.map(k=>row[k]);
      const [open,high,low,close,volume]=cells.map(Number);
      const stamp=Date.parse(date+'T00:00:00Z');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,10)!==date||!/^\d{6}$/.test(code)||!name||cells.some(v=>!v || !Number.isFinite(Number(v)))||low<=0||volume<=0||low>Math.min(open,close)||high<Math.max(open,close))throw Error('第 '+(i+2)+' 行的日期、代码或行情数值无效');
      const id=date+'|'+code;if(seen.has(id))throw Error('第 '+(i+2)+' 行有重复的股票和日期');
      seen.add(id);dateSet.add(date);if(!groups.has(code))groups.set(code,[]);
      groups.get(code).push({date,code,name,open,high,low,close,volume});
    });
    const events=[];let first=null;
    for(const bars of groups.values()){
      bars.sort((a,b)=>a.date.localeCompare(b.date));
      if(bars.length>=30 && (!first || bars[29].date<first))first=bars[29].date;
      for(let i=29;i<bars.length;i++){
        const b=bars[i],prev=bars[i-1];
        const high30=Math.max(...bars.slice(i-29,i+1).map(x=>x.high));
        const ma5=bars.slice(i-4,i+1).reduce((s,x)=>s+x.close,0)/5;
        const volumeRatio=b.volume/prev.volume, highDistance=100*(1-b.close/high30), amplitude=100*(b.high-b.low)/prev.close;
        if(volumeRatio<2 || highDistance>3 || b.close<=ma5 || amplitude<6)continue;
        const next=bars[i+1],path=[];
        for(let j=i+1;j<=Math.min(i+10,bars.length-1);j++){
          path.push({date:bars[j].date,day:j-i,return:100*(bars[j].close/(j===i+1?bars[j].open:bars[j-1].close)-1)});
        }
        events.push({signalDate:b.date,code:b.code,name:b.name,signalClose:b.close,industry:[],volumeRatio,highDistance,amplitude,change:100*(b.close/prev.close-1),entryDate:next?.date,entryPrice:next?.open,path,unbuyable:!!next && next.high===next.low && next.open>b.close});
      }
    }
    if(!first)throw Error('至少一只股票需要 30 个交易日行情');
    return {dates:[...dateSet].sort().filter(d=>d>=first),events,benchmark:[],coveredCount:groups.size,imported:true};
  }
  const lib={rank,simulate,importDaily,freezeDate,isMainBoard};
  if(typeof module==='object' && module.exports)module.exports=lib;else root.Quant=lib;
})(globalThis);
