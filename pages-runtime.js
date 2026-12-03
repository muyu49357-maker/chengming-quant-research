'use strict';
function pagesFile(route) {
  if (route === '../data/backtest-master.json') return 'data/backtest-master.json';
  if (!route.startsWith('/api/')) return route;
  const url = new URL(route, 'https://snapshot.invalid');
  const path = url.pathname.slice(1);
  if (['api/all/event-round', 'api/all/emotion-cycle'].includes(path) && typeof DecompressionStream === 'function') return path + '.bin';
  if (path.startsWith('api/index-strategy/')) return path;
  if (path.endsWith('.csv')) return path;
  const date = url.searchParams.get('date');
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return path + '/' + date + (path === 'api/all/tape' ? '.bin' : '.json');
  }
  const period = url.searchParams.get('period');
  if (period && /^[a-z]+$/.test(period)) return path + '/' + period + '.json';
  return path + '.json';
}
async function pagesFetch(route, init) {
  const file = pagesFile(route);
  const response = await fetch(file, init);
  if (!response.ok || !file.endsWith('.bin')) return response;
  if (typeof DecompressionStream !== 'function') {
    throw Error('请使用支持 gzip 解压的新版手机浏览器读取当日盘口。');
  }
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip')), {
    headers: {'Content-Type': 'application/json; charset=utf-8'}
  });
}
