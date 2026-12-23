// Servidor estático mínimo (sem dependências) para a Railway: node server.js
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=__dirname,PORT=process.env.PORT||3000;
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon','.md':'text/plain; charset=utf-8'};
const PUBLIC=new Set(['index.html','sw.js','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png']);
http.createServer((req,res)=>{
  let p=decodeURIComponent((req.url||'/').split('?')[0]);if(p==='/')p='/index.html';
  const name=path.posix.normalize(p).replace(/^\/+/,'');
  if(!PUBLIC.has(name)){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Não encontrado');}
  fs.readFile(path.join(ROOT,name),(err,data)=>{
    if(err){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Não encontrado')}
    const ext=path.extname(name);
    res.writeHead(200,{'Content-Type':MIME[ext]||'application/octet-stream','Cache-Control':(ext==='.html'||name==='sw.js'||ext==='.webmanifest')?'no-cache':'public, max-age=86400'});
    res.end(data)})
}).listen(PORT,'0.0.0.0',()=>console.log('ZapMock Studio em http://0.0.0.0:'+PORT));
