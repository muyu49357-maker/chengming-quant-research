/* Daily signals confirmed at the close. Positions from separate dates are independent lots. */
(function(root) {
  'use strict';
  const holdingDays=10;
  const fee=31/20000;
  const strategies=Object.freeze([
    {id:'gaprepair',name:'跳空回补',rule:'开盘较昨收低至少 2%，当日收盘回到昨收或更高。显示开盘缺口幅度。',scoreLabel:'开盘缺口',scoreUnit:'%'},
    {id:'squeeze',name:'窄幅突破',rule:'截至昨收，最近 10 个日收益的标准差不高于更早 40 个日收益标准差的 70%，当日收盘突破此前 10 日最高收盘。',scoreLabel:'突破幅度',scoreUnit:'%'},
    {id:'relative',name:'双周期相对强势',rule:'相对沪深 300，过去 60 个交易日累计收益领先至少 5 个百分点，过去 10 个交易日也领先。按同一交易日期对齐。',scoreLabel:'60 日超额收益',scoreUnit:'百分点'}
  ].map(Object.freeze));
  const pct=(value,base)=>100*(value/base-1);

  function volatility(bars,from,to) {
    const values=[];
    for(let i=from;i<=to;i++) values.push(pct(bars[i].close,bars[i-1].close));
    const average=values.reduce((sum,x)=>sum+x,0)/values.length;
    return Math.sqrt(values.reduce((sum,x)=>sum+(x-average)**2,0)/values.length);
  }

  function score(stock,quote,indexWindow,pools) {
    const {bar,prev,index}=quote;
    if (!prev) return;
    const add=(id,value)=>pools[id].push({code:stock.code,name:stock.name,close:bar.close,
      change:pct(bar.close,prev),score:value});
    if (bar.open<=prev*.98 && bar.close>=prev) add('gaprepair',-pct(bar.open,prev));
    const bars=stock.bars;
    if(index>=51) {
      const high=Math.max(...bars.slice(index-10,index).map(b=>b.close));
      if(bar.close>high && volatility(bars,index-10,index-1)<=.7*volatility(bars,index-50,index-11)) {
        add('squeeze',pct(bar.close,high));
      }
    }
    if(!indexWindow) return;
    const b60=stock.quotes.get(indexWindow.date60), b10=stock.quotes.get(indexWindow.date10);
    if(!b60||!b10) return;
    const excess60=pct(bar.close,b60.bar.close)-indexWindow.ret60;
    if(excess60>=5-1e-10 && pct(bar.close,b10.bar.close)>indexWindow.ret10+1e-10) add('relative',excess60);
  }

  function makeCalendar(rows) {
    const prices=new Map(), relativeWindows=new Map();
    for(const row of rows) {
      if(!Number.isFinite(row.close)||row.close<=0||prices.has(row.date)) throw Error('指数日线无效：'+row.date);
      prices.set(row.date,row.close);
    }
    const dates=[...prices.keys()].sort();
    for(let i=60;i<dates.length;i++) {
      const date=dates[i],date10=dates[i-10],date60=dates[i-60],close=prices.get(date);
      relativeWindows.set(date,{date10,date60,ret10:pct(close,prices.get(date10)),ret60:pct(close,prices.get(date60))});
    }
    return {dates,prices,relativeWindows};
  }

  function makeSecurities(stocks,end) {
    const securities=new Map();
    for(const s of stocks) {
      if(securities.has(s.code)) throw Error('股票代码重复：'+s.code);
      const bars=s.bars.filter(b=>b.date<=end && b.volume>0).sort((a,b)=>a.date.localeCompare(b.date));
      const quotes=new Map();
      bars.forEach((bar,index)=>{
        if(![bar.open,bar.high,bar.low,bar.close,bar.volume].every(v=>Number.isFinite(v)&&v>0)
            || bar.high+1e-8<Math.max(bar.open,bar.close) || bar.low-1e-8>Math.min(bar.open,bar.close)
            || quotes.has(bar.date)) throw Error('日线无效：'+s.code+' '+bar.date);
        quotes.set(bar.date,{bar,index,prev:bars[index-1]?.close});
      });
      if(s.settlement && (!s.settlement.date || !Number.isFinite(s.settlement.price) || s.settlement.price<0)) {
        throw Error('终止上市结算记录无效：'+s.code);
      }
      securities.set(s.code,{...s,bars,quotes});
    }
    return securities;
  }

  function atLimit(security,date,quote,buy) {
    const {bar,prev}=quote;
    let price=buy?bar.limitUp:bar.limitDown;
    if (!(Number.isFinite(price) && price>0)) {
      if(!prev) return false;
      const code=security.code, name=bar.name||security.name;
      let rate=.10;
      if(code.startsWith('30')||code.startsWith('68'))rate=.20;
      else if(/^[489]/.test(code))rate=.30;
      else if(date<'2026-07-06' && /ST/i.test(name))rate=.05;
      price=Math.round(prev*(buy?1+rate:1-rate)*100)/100;
    }
    return buy?bar.open>=price-1e-8:bar.close<=price+1e-8;
  }

  function counts() {
    return {signalDays:0,candidates:0,attempted:0,opened:0,cashBlocked:0,openBlocked:0,noQuote:0,pending:0};
  }

  function newAccount() {
    return {cash:1,peak:1,drawdown:0,closed:[],positions:[],curve:[],perDay:[],
      orders:null,wins:0,count:0,delayed:0,signalWins:0,signalCount:0};
  }

  function executeOpen(account,securities,date,index) {
    const order=account.orders;
    if (!order) return;
    const budget=Math.min(order.cap,Math.max(0,account.cash))/order.picks.length;
    for (const pick of order.picks) {
      const stats=order.stats;
      stats.pending--;
      stats.attempted++;
      pick.plannedDate=date;
      const security=securities.get(pick.code),quote=security.quotes.get(date);
      if (!quote) pick.execution='noQuote';
      else if (atLimit(security,date,quote,true)) pick.execution='openBlocked';
      else {
        const funded=budget>1e-12;
        pick.execution=funded?'opened':'cashBlocked';
        const paid=funded?budget:0;
        // Keep a zero-capital observation for executable signals if the fund has no spending cash.
        // Its outcome is included only in signalStats.
        const quantity=paid/((1+fee)*quote.bar.open);
        account.cash-=paid;
        account.positions.push({pick,code:pick.code,name:pick.name,signalDate:stats.date,start:date,
          due:index+holdingDays-1,entryPrice:quote.bar.open,budget:paid,quantity,
          value:quantity*quote.bar.open,last:date});
        if (funded) pick.entryDate=date;
      }
      stats[pick.execution]++;
    }
    if(account.cash<0 && account.cash>-1e-11)account.cash=0;
    account.orders=null;
  }

  function markClose(account,securities,date,index,keepTrades) {
    const remaining=[];
    for (const p of account.positions) {
      const s=securities.get(p.code),q=s.quotes.get(date);
      const settles=s.settlement && date>=s.settlement.date;
      if(q){p.value=p.quantity*q.bar.close;p.last=date;}
      if(!settles && (index<p.due || !q || atLimit(s,date,q,false))) {
        if(index>=p.due && p.budget>0)account.delayed++;
        remaining.push(p);
        continue;
      }
      const exit=settles?s.settlement.price:q.bar.close;
      const proceeds=p.quantity*exit*(1-fee);
      const net=exit/p.entryPrice*(1-fee)/(1+fee)-1;
      p.pick.signalReturn=net;
      p.pick.exitDate=date;
      account.signalCount++;
      if(net>0)account.signalWins++;
      if(p.budget>0) {
        account.cash+=proceeds;
        account.count++;
        if(net>0)account.wins++;
        if(keepTrades) {
          const {pick,...position}=p;
          account.closed.push({...position,end:date,exitPrice:exit,net,settled:Boolean(settles)});
        }
      }
    }
    account.positions=remaining;
    return account.cash+remaining.reduce((sum,p)=>sum+p.value,0);
  }

  function replayDay(account,candidates,securities,date,index,benchmark,keepTrades) {
    executeOpen(account,securities,date,index);
    const equity=markClose(account,securities,date,index,keepTrades);
    account.peak=Math.max(account.peak,equity);
    account.drawdown=Math.min(account.drawdown,equity/account.peak-1);
    account.curve.push({date,equity,benchmark});
    const n=candidates.length;
    const stats={date,...counts(),signalDays:Number(n>0),candidates:n,pending:n};
    candidates.forEach((stock,i)=>{stock.rank=i+1;stock.execution='pending';});
    account.perDay.push(stats);
    if(n)account.orders={picks:candidates,stats,cap:equity/holdingDays};
  }

  function finish(account) {
    const audit=counts();
    for(const day of account.perDay)for(const key of Object.keys(audit))audit[key]+=day[key];
    const {count,wins,delayed,cash,closed,perDay,curve}=account;
    const positions=account.positions.filter(p=>p.budget>0).map(({pick,...p})=>p);
    const last=curve.at(-1);
    const signalStats={completed:account.signalCount,wins:account.signalWins,
      win:account.signalCount?account.signalWins/account.signalCount:null,
      open:account.positions.length,unbuyable:audit.openBlocked+audit.noQuote,pending:audit.pending};
    return {win:count?wins/count:null,net:last?last.equity-1:null,drawdown:last?account.drawdown:null,
      count,wins,open:positions.length,skipped:audit.attempted-audit.opened,delayed,cash,closed,positions,perDay,curve,audit,signalStats};
  }

  function runFresh(data,{retainDaily=true,retainTrades=true}={}) {
    if(!Array.isArray(data.stocks)||!data.stocks.length||!data.start||!data.end||data.start>data.end) {
      throw Error('行情缺少股票、验证起止日期，或区间无效');
    }
    const calendar=makeCalendar(data.benchmark||[]);
    if(!calendar.dates.length)throw Error('缺少沪深 300 交易日历');
    const securities=makeSecurities(data.stocks,data.end);
    const dates=calendar.dates.filter(d=>d>=data.start&&d<=data.end);
    const base=calendar.prices.get(dates[0]),benchCurve=[];
    let peak=1,minDD=0;
    const accounts=Object.fromEntries(strategies.map(s=>[s.id,newAccount()]));
    const daily={},coverage={};
    for(const [index,date] of dates.entries()) {
      const value=calendar.prices.get(date)/base;
      peak=Math.max(peak,value);
      minDD=Math.min(minDD,value/peak-1);
      benchCurve.push({date,equity:value});
      const pools=Object.fromEntries(strategies.map(s=>[s.id,[]]));
      coverage[date]=0;
      for(const stock of securities.values()) {
        const quote=stock.quotes.get(date);
        if(!quote)continue;
        coverage[date]++;
        score(stock,quote,calendar.relativeWindows.get(date),pools);
      }
      for(const {id} of strategies) {
        // Display order only. The whole candidate list receives equal allocations.
        pools[id].sort((a,b)=>b.score-a.score||a.code.localeCompare(b.code));
        replayDay(accounts[id],pools[id],securities,date,index,value,retainTrades);
      }
      if(retainDaily)daily[date]=pools;
    }
    const last=benchCurve.at(-1)?.equity;
    const benchmark={net:last==null?null:last-1,drawdown:last==null?null:minDD,curve:benchCurve};
    const results=Object.fromEntries(strategies.map(s=>[s.id,finish(accounts[s.id])]));
    return {dates,strategies,daily,coverage,results,benchmark};
  }
  const lib=Object.freeze({strategies,runFresh});
  if(typeof module==='object' && module.exports)module.exports=lib;
  else root.Validation=lib;
})(globalThis);
