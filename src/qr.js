import QRCode from '../vendor/qr/index.js';
import levels from '../vendor/qr/QRErrorCorrectLevel.js';

const stablePath = /^\/(?:l\/[a-z0-9_-]{1,80}(?:\/[gc]\/[a-z0-9_-]{1,120})?)?$/i;

export function qrResponse(request, env) {
  const url = new URL(request.url);
  const path = url.searchParams.get('path') || '/';
  if (!stablePath.test(path)) return new Response('Velg et bibliotek, en kategori eller en veiledning.', {status: 400});
  const origin = env.PUBLIC_ORIGIN || url.origin;
  const qr = new QRCode(-1, levels.M);
  qr.addData(new URL(path, origin).href);
  qr.make();
  const dimension = qr.getModuleCount() + 8;
  const marks = [];
  for (let row = 0; row < qr.getModuleCount(); row++) {
    for (let col = 0; col < qr.getModuleCount(); col++) {
      if (qr.isDark(row, col)) marks.push(`M${col+4} ${row+4}h1v1h-1z`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 ${dimension} ${dimension}" shape-rendering="crispEdges"><title>QR-kode til BibliotekHjelp</title><rect width="100%" height="100%" fill="white"/><path fill="black" d="${marks.join('')}"/></svg>`;
  const headers = {'Content-Type':'image/svg+xml; charset=utf-8','Cache-Control':'public, max-age=86400'};
  if (url.searchParams.has('download')) headers['Content-Disposition'] = 'attachment; filename="bibliotekhjelp-qr.svg"';
  return new Response(svg,{headers});
}
