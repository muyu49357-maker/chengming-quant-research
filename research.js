'use strict';
const $=id=>document.getElementById(id);
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const percent=(v,signed=false)=>v==null?'—':(signed && v>0?'+':'')+(v*100).toFixed(2)+'%';
const color=v=>v>0?'pos':v<0?'neg':'';
const icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
let data,result,sourceLabel='',selectedView='overview',drawMode=false,expanded=false;
const settings=()=>({rule:$('rule').value,windowSize:$('period').value==='forward'?Infinity:Number($('period').value),forward:$('period').value==='forward',hold:Number($('hold').value),cost:Number($('cost').value)});
function notice(text){$('notice').textContent=text;$('notice').hidden=!text;}
async function showLanAccess(){
  try {
    const response=await pagesFetch('/api/all/access',{cache:'no-store'});
    if(!response.ok)return;
    const {lanUrl}=await response.json();
    if(!lanUrl)return;
    const url=new URL(lanUrl);
    if(!['http:','https:'].includes(url.protocol))return;
    const link=$('lanAccessUrl');
    link.href=url.href;link.textContent=url.host;
    $('lanAccess').hidden=false;
  } catch { /* The local address is optional in offline views. */ }
}
showLanAccess();
function modal(title,body){$('dlgTitle').textContent=title;$('dlgBody').innerHTML=body;if(!$('dialog').open)$('dialog').showModal();}
function view(name){
  if(!name)name='index-strategy';
  selectedView=['overview','daily','index-strategy','largecap','largecapdaily','archive','signals','portfolio'].includes(name)?name:'overview';
  const names={'index-strategy':['沪深主板策略研究','按交易日查看模拟入选，比较固定规则的出手胜率、盈亏比和扣费收益。'],overview:['近五年策略对比','按策略和区间比较盈亏比、胜率、扣费收益和最大回撤，按交易日核对模拟入选。'],daily:['主板每日选股','按所选交易日的收盘盘面，筛选沪深主板股票并核对模拟结果。'],largecap:['历史研究','近五年窗口内，复测固定 100 只股票的原规则。'],largecapdaily:['历史研究','查看固定 100 只股票的窗口内收盘名单。'],archive:['历史实验','原放量近高策略的历史回看，可调整参数或导入日线。'],signals:['信号选股','按信号日查看候选股票与入选因子。'],portfolio:['模拟组合','旧版放量近高实验的模拟明细。']};
  [$('title').textContent,$('subtitle').textContent]=names[selectedView];
  const legacy=['archive','signals','portfolio'].includes(selectedView);
  $('universeReport').hidden=selectedView!=='overview';$('allDailyMount').hidden=selectedView!=='daily';
  $('indexStrategy').hidden=selectedView!=='index-strategy';
  $('comparison').hidden=selectedView!=='largecap';$('dailyPage').hidden=selectedView!=='largecapdaily';
  $('archiveMenu').hidden=['overview','daily','index-strategy'].includes(selectedView);
  $('legacyControls').hidden=!legacy;$('importBtn').hidden=!legacy;
  $('asofLabel').textContent=legacy?'实验行情快照':'最近行情';
  $('asof').textContent=legacy?(data?.dates.at(-1)||'载入中'):(window.marketAsOf||'载入中');
  $('overview').hidden=selectedView!=='archive';$('signals').hidden=!['archive','signals'].includes(selectedView);$('portfolio').hidden=selectedView!=='portfolio';
  if(selectedView==='overview'){
    $('asofLabel').textContent='对比行情截至';$('asof').textContent=window.allReportEnd||'载入中';
  }else if(selectedView==='daily'){
    $('asofLabel').textContent='最近收盘';$('asof').textContent=window.allLiveEnd||'载入中';
  }
  if(selectedView==='index-strategy'){
    $('asofLabel').textContent='信号日期';$('asof').textContent='读取中';
  }
  const active=$('archiveMenu').hidden?selectedView:'largecap';
  document.querySelectorAll('nav button').forEach(b=>{b.classList.toggle('active',b.dataset.view===active);b.setAttribute('aria-pressed',String(b.dataset.view===active));});
  if(result && legacy)render();
  window.dispatchEvent(new Event("research-view"));
}
function install(d,label){
  data=d;sourceLabel=label;
  const last=d.imported?d.dates.at(-1):d.dates.at(-2);
  $('signalDate').innerHTML=d.dates.filter(date=>date<=last).toReversed().map(date=>'<option>'+date+'</option>').join('');
  if(['archive','portfolio','signals'].includes(selectedView))$('asof').textContent=d.dates.at(-1);
  $('search').value='';expanded=false;notice('');render();
}
function render(){
  if(!data)return;
  const opt=settings();result=Quant.simulate(data,opt);
  const n=result.closed.length, end=result.curve.at(-1);
  const basis=data.imported?'自选股票池':'历史快照';
  const metrics=[
    ['模拟组合收益',percent(result.net,true),end?'初始净值 1.0000':'区间暂无行情','chart'],
    ['已结束持仓胜率',percent(result.win),result.wins+' 笔盈利 / '+n+' 笔已结束','target'],
    ['组合最大回撤',percent(end?result.drawdown:null),'按每日收盘净值计算','dip'],
    ['已结束持仓',String(n),result.positions.length+' 笔期末仍持有','bars']
  ];
  $('metrics').innerHTML=metrics.map(([name,value,note,ic],i)=>'<article class="metric '+(i===0?'primary':'')+'"><div class="metric-top">'+name+icon(ic)+'</div><strong>'+value+'</strong><small>'+note+'</small></article>').join('');
  const strict=opt.rule==='tight';
  const steps=[['放量突破','成交量比 ≥ 2，收盘站上 MA5'],['确认价格位置','距 30 日高点 ≤ '+(strict?'1':'3')+'%，振幅 ≥ 6%'],[strict?'过滤过热信号':'组合构建',strict?'当日涨幅 ≤ 8%，每轮最多 5 只':'按距高点、量比排序，每轮最多 5 只']];
  $('method').innerHTML='<div class="steps">'+steps.map(([a,b])=>'<div class="step"><i></i><div><strong>'+a+'</strong><p>'+b+'</p></div></div>').join('')+'</div>';
  $('chartCaption').textContent=result.curve.length?result.curve[0].date+' 至 '+end.date+' · '+basis+' · '+(opt.forward?'冻结后验证':'历史回看'):'冻结日为 2026-09-08。导入后续日线可计算该区间。';
  renderChart();renderSignals();renderLedger();
}
function renderChart(){
  if(!result || $('overview').hidden)return;
  $('navCurve').classList.toggle('on',!drawMode);$('ddCurve').classList.toggle('on',drawMode);
  let peak=1,benchPeak=1;
  const series=result.curve.map(c=>{
    peak=Math.max(peak,c.equity);if(c.benchmark!=null)benchPeak=Math.max(benchPeak,c.benchmark);
    return {date:c.date,a:drawMode?c.equity/peak-1:c.equity,b:c.benchmark==null?null:(drawMode?c.benchmark/benchPeak-1:c.benchmark)};
  });
  const hasBench=series.some(p=>p.b!=null);
  $('legend').innerHTML='<span class="key">模拟组合</span>'+(hasBench?'<span class="key bench">沪深 300</span>':'');
  const plot=$('plot');
  if(!series.length){plot.innerHTML='<div class="empty">此区间暂无可验证样本</div>';return;}
  const w=Math.max(260,plot.clientWidth),h=plot.clientHeight||206,left=48,right=w-10,top=12,bottom=h-27;
  const all=series.flatMap(p=>p.b==null?[p.a]:[p.a,p.b]);let lo=Math.min(...all),hi=Math.max(...all);
  const pad=Math.max((hi-lo)*.09,.002);lo-=pad;hi=drawMode?0:hi+pad;
  const X=i=>left+(right-left)*i/Math.max(1,series.length-1),Y=v=>top+(hi-v)/(hi-lo)*(bottom-top);
  const fmt=v=>drawMode?(v*100).toFixed(1)+'%':v.toFixed(3);
  let grid='';
  for(let i=0;i<=4;i++){const val=hi-(hi-lo)*i/4,y=Y(val);grid+='<line x1="'+left+'" x2="'+right+'" y1="'+y+'" y2="'+y+'" stroke="#e8e8f0" stroke-dasharray="3 4"/><text x="'+(left-7)+'" y="'+(y+4)+'" text-anchor="end">'+fmt(val)+'</text>';}
  const ticks=Math.min(series.length,w<400?3:5);
  for(let i=0;i<ticks;i++){const j=Math.round((series.length-1)*i/Math.max(1,ticks-1));grid+='<text x="'+X(j)+'" y="'+(h-5)+'" text-anchor="'+(i===0?'start':i===ticks-1?'end':'middle')+'">'+series[j].date.slice(5)+'</text>';}
  function path(key){let pen=false;return series.map((p,i)=>{if(p[key]==null){pen=false;return '';}const m=pen?'L':'M';pen=true;return m+X(i).toFixed(2)+' '+Y(p[key]).toFixed(2);}).join(' ');}
  const line=path('a'),last=series.length-1;
  plot.innerHTML='<svg role="img" aria-label="'+(drawMode?'每日组合回撤':'每日组合净值')+'" viewBox="0 0 '+w+' '+h+'"><defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="#745be6" stop-opacity=".19"/><stop offset="1" stop-color="#745be6" stop-opacity=".01"/></linearGradient></defs>'+grid+'<path d="'+line+' L'+X(last)+' '+bottom+' L'+left+' '+bottom+' Z" fill="url(#shade)"/><path d="'+path('b')+'" stroke="#91a0b9" stroke-width="2" stroke-dasharray="6 5"/><path d="'+line+'" stroke="#7155d8" stroke-width="2.8"/><circle cx="'+X(last)+'" cy="'+Y(series[last].a)+'" r="4" fill="#7155d8" stroke="white" stroke-width="2"/></svg><div class="tooltip" hidden></div>';
  const tip=plot.querySelector('.tooltip');
  plot.onpointermove=ev=>{const x=ev.clientX-plot.getBoundingClientRect().left;const p=series[Math.round(Math.max(0,Math.min(1,(x-left)/(right-left)))*last)];tip.hidden=false;tip.textContent=p.date+' · '+fmt(p.a);tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,x-50))+'px';};
  plot.onpointerleave=()=>{tip.hidden=true;};
}
function renderSignals(){
  if(!data)return;
  const date=$('signalDate').value, q=$('search').value.trim().toLowerCase();
  const pool=Quant.rank(data.events.filter(e=>e.signalDate===date),$('rule').value);
  const filtered=pool.filter(e=>(e.name+' '+e.code).toLowerCase().includes(q));
  $('poolCount').textContent=sourceLabel+' · '+date+' 收盘 · '+pool.length+' 只命中'+(q?' · 匹配 '+filtered.length+' 只':'');
  const shown=expanded?filtered:filtered.slice(0,8);
  $('signalRows').innerHTML=shown.map((e,i)=>'<tr><td class="stock"><button data-idx="'+i+'">'+escapeHtml(e.name)+'</button><small>'+escapeHtml(e.code)+'</small></td><td>'+e.signalClose.toFixed(2)+'</td><td class="'+color(e.change)+'">'+percent(e.change/100,true)+'</td><td>'+e.volumeRatio.toFixed(2)+' ×</td><td>'+e.highDistance.toFixed(2)+'%</td><td>'+e.amplitude.toFixed(2)+'%</td></tr>').join('')||'<tr><td colspan="6" class="empty">'+(q?'没有匹配的股票':'当日无符合条件的信号')+'</td></tr>';
  $('signalRows').querySelectorAll('button').forEach(b=>b.onclick=()=>{
    const e=shown[Number(b.dataset.idx)];
    modal(e.name+' · '+e.code,'<p>'+escapeHtml(date)+' 收盘 '+e.signalClose.toFixed(2)+' 元，成交量为上一交易日的 '+e.volumeRatio.toFixed(2)+' 倍。</p><p>距 30 日高点 '+e.highDistance.toFixed(2)+'%，振幅 '+e.amplitude.toFixed(2)+'%，当日涨幅 '+percent(e.change/100,true)+'。</p><p>行业：'+escapeHtml(e.industry?.join(' / ')||'未提供')+'</p>');
  });
  $('more').hidden=filtered.length<=8;$('more').textContent=expanded?'收起信号':'展开全部 '+filtered.length+' 只';
}
function renderLedger(){
  const f=$('ledgerFilter').value, r=result;
  const rows=[...(f==='closed'?[]:r.positions),...(f==='open'?[]:r.closed)].sort((a,b)=>b.start.localeCompare(a.start)||a.e.code.localeCompare(b.e.code));
  $('ledgerSummary').textContent='期末持仓 '+r.positions.length+' 笔 · 已结束 '+r.closed.length+' 笔 · 无法建仓 '+r.skipped+' 笔';
  $('ledger').innerHTML=rows.map(p=>{const v=p.net??p.value/p.budget-1;return '<tr><td class="stock">'+escapeHtml(p.e.name)+'<small>'+escapeHtml(p.e.code)+'</small></td><td>'+escapeHtml(p.e.signalDate)+'</td><td>'+escapeHtml(p.start)+'</td><td>'+escapeHtml(p.end||p.last)+'</td><td>'+(p.end?'已结束':'持有中')+'</td><td class="'+color(v)+'">'+percent(v,true)+'</td></tr>';}).join('')||'<tr><td class="empty" colspan="6">当前筛选下没有持仓记录</td></tr>';
}
async function loadSnapshot(){
  const res=await pagesFetch('../data/backtest-master.json',{cache:'no-cache'});
  if(!res.ok)throw Error('快照读取失败');
  install(await res.json(),'本地历史快照');
}
$('importBtn').onclick=()=>{modal('导入股票日线','<p>选取 UTF-8 CSV，每行一只股票的一个交易日。按同一复权口径提供开高低收，成交量单位保持一致。每只股票至少 30 根日线后才会产生信号。</p><code>date,code,name,open,high,low,close,volume</code><p>日期示例 2026-09-09，代码保留六位。导入仅在本页内存生效，可一次导入多只股票。自选股票池可能存在选择偏差。</p><input id="csv" aria-label="选择日线 CSV" type="file" accept=".csv,text/csv"><p id="fileMsg" role="status"></p><button id="restore" class="dialog-btn">恢复本地历史快照</button>');
  $('csv').onchange=async ev=>{const f=ev.target.files[0];if(!f)return;try{if(f.size>20*1024*1024)throw Error('文件超过 20 MB，请分股票池导入');const d=Quant.importDaily(await f.text());install(d,'导入日线');$('dialog').close();notice('已载入 '+f.name+' · '+d.coveredCount+' 只股票 · 行情截至 '+d.dates.at(-1));}catch(e){$('fileMsg').textContent=e.message;}};
  $('restore').onclick=async()=>{try{await loadSnapshot();$('dialog').close();}catch(e){$('fileMsg').textContent=e.message;}};
};
$('methodBtn').onclick=()=>modal('回测计算口径','<p>从区间首日开始，每隔所选持有天数按收盘信号排名。距高点越近越靠前，其次取成交量比较高者，同分按代码排序。最多选五只，各分配组合资金的 20%，空位保留现金。</p><p>次日开盘模拟建仓，持有期末收盘退出。无法按次日开盘估值或快照标记一字涨停的名额留作现金。导入数据对向上一字板作保守排除。退出按收盘估算，未模拟跌停卖出限制、整手、最低佣金和市场冲击。</p><p>双边总成本平分到入场与退出。胜率为扣费后盈利的已结束持仓数除以全部已结束持仓数。回撤为每日收盘组合净值相对历史峰值的最大跌幅。沪深 300 按区间首日归一化。</p><p>限涨幅参数于 2026-09-08 冻结，此前成绩属于回看。改变参数或自选样本后应重新验证。项目快照按当时可取得的股票池计算，退市股缺失可能抬高成绩。</p>');
$('closeDlg').onclick=()=>$('dialog').close();
$('dialog').onclick=e=>{if(e.target===$('dialog')){const r=$('dialog').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('dialog').close();}};
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{location.hash=b.dataset.view;});
window.onhashchange=()=>view(location.hash.slice(1));
for(const id of ['rule','period','hold','cost'])$(id).onchange=()=>{expanded=false;render();};
$('signalDate').onchange=()=>{expanded=false;renderSignals();};$('search').oninput=renderSignals;$('ledgerFilter').onchange=()=>{if(result)renderLedger();};
$('more').onclick=()=>{expanded=!expanded;renderSignals();};$('navCurve').onclick=()=>{drawMode=false;renderChart();};$('ddCurve').onclick=()=>{drawMode=true;renderChart();};
new ResizeObserver(()=>renderChart()).observe($('plot'));
view(location.hash.slice(1));
let loadingArchive=false;
function loadLegacy() {
  if (data || loadingArchive || !['archive','signals','portfolio'].includes(selectedView)) return;
  loadingArchive=true;
  loadSnapshot().catch(()=>notice('未能读取历史快照，可重新打开历史研究或导入日线。')).finally(()=>{loadingArchive=false;});
}
window.addEventListener('research-view',loadLegacy);loadLegacy();
