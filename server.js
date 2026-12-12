const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const zlib = require('node:zlib');

const ROOT = __dirname;
const DATA_ROOT = path.resolve(process.env.LEAF_DATA_DIR || path.join(ROOT, '.leaf-data'));
const DATA = path.join(DATA_ROOT, 'rooms');
const TEX_CACHE = process.env.TECTONIC_CACHE_DIR || path.join(DATA_ROOT, 'tectonic-cache');
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';
const TECTONIC = process.env.TECTONIC_BIN || 'tectonic';
const MAX_BODY = 140 * 1024 * 1024;
const MAX_ZIP = 100 * 1024 * 1024;
const rooms = new Map();
const syncResults = new Map();
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
function crc32(data) { let crc = 0xffffffff; for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(TEX_CACHE, { recursive: true });

function safeRoom(id) { return /^[a-f0-9]{36}$/.test(id || ''); }
function safeName(name) { return String(name || 'main.tex').replace(/\\/g, '/').replace(/^\/+/, ''); }
function cleanFiles(files) {
  const output = {};
  if (!files || typeof files !== 'object' || Array.isArray(files)) throw new Error('Project files are missing.');
  for (const [raw, value] of Object.entries(files)) {
    const name = safeName(raw);
    if (!name || name.split('/').some(part => !part || part === '.' || part === '..') || name.includes(':')) throw new Error(`Unsafe project path: ${raw}`);
    if (typeof value === 'string') { if (Buffer.byteLength(value, 'utf8') > 12 * 1024 * 1024) throw new Error(`${name} exceeds the 12 MB text-file limit.`); output[name] = value; }
    else if (value && value.encoding === 'base64' && typeof value.data === 'string') { if (value.data.length > 85 * 1024 * 1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value.data)) throw new Error(`${name} has invalid or oversized binary data.`); output[name] = { encoding:'base64', data:value.data }; }
    else throw new Error(`${name} must be a text file or a base64 asset.`);
  }
  if (!Object.keys(output).length) throw new Error('Project has no files.');
  return output;
}
function makeZip(files) {
  const localParts = [], centralParts = []; let offset = 0;
  const now = new Date(), dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2), dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const [name, value] of Object.entries(files)) {
    const filename = Buffer.from(name, 'utf8'), data = typeof value === 'string' ? Buffer.from(value, 'utf8') : Buffer.from(value.data, 'base64');
    if (data.length > 0xffffffff) throw new Error(`${name} is too large for a ZIP archive.`);
    const crc = crc32(data);
    const compressed = zlib.deflateRawSync(data, { level: 6 });
    if (compressed.length > 0xffffffff || offset + 30 + filename.length + compressed.length > 0xffffffff) throw new Error('Project is too large for a standard ZIP archive.');
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6); local.writeUInt16LE(8, 8); local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(filename.length, 26);
    localParts.push(local, filename, compressed);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(0x0314, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8); central.writeUInt16LE(8, 10); central.writeUInt16LE(dosTime, 12); central.writeUInt16LE(dosDate, 14); central.writeUInt32LE(crc, 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(filename.length, 28); central.writeUInt32LE(offset, 42);
    centralParts.push(central, filename); offset += local.length + filename.length + compressed.length;
  }
  if (centralParts.length / 2 > 65535) throw new Error('Project has too many files for a standard ZIP archive.');
  const central = Buffer.concat(centralParts), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centralParts.length / 2, 8); end.writeUInt16LE(centralParts.length / 2, 10); end.writeUInt32LE(central.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, central, end]);
}
function rawBody(req, limit=MAX_ZIP) { return new Promise((resolve,reject)=>{const chunks=[];let size=0;req.on('data',c=>{size+=c.length;if(size>limit){reject(new Error('ZIP archive is too large (100 MB maximum).'));req.destroy()}else chunks.push(c)});req.on('end',()=>resolve(Buffer.concat(chunks)));req.on('error',reject)}); }
function parseZip(zip) {
  if (zip.length<22 || zip.length>MAX_ZIP) throw new Error('Choose a ZIP archive up to 100 MB.');
  let eocd=-1;for(let i=zip.length-22;i>=Math.max(0,zip.length-65557);i--){if(zip.readUInt32LE(i)===0x06054b50){eocd=i;break}}
  if(eocd<0)throw new Error('This file is not a valid ZIP archive.');
  const count=zip.readUInt16LE(eocd+10),centralSize=zip.readUInt32LE(eocd+12),centralOffset=zip.readUInt32LE(eocd+16);if(count>10000||centralOffset+centralSize>zip.length)throw new Error('The ZIP central directory is invalid or contains too many files.');
  const entries=[];let pos=centralOffset,total=0;
  for(let i=0;i<count;i++){
    if(pos+46>zip.length||zip.readUInt32LE(pos)!==0x02014b50)throw new Error('A ZIP directory entry is damaged.');
    const flags=zip.readUInt16LE(pos+8),method=zip.readUInt16LE(pos+10),expectedCrc=zip.readUInt32LE(pos+16),compressed=zip.readUInt32LE(pos+20),size=zip.readUInt32LE(pos+24),n=zip.readUInt16LE(pos+28),x=zip.readUInt16LE(pos+30),c=zip.readUInt16LE(pos+32),local=zip.readUInt32LE(pos+42);
    const name=zip.subarray(pos+46,pos+46+n).toString((flags&0x800)?'utf8':'utf8');pos+=46+n+x+c;
    if(name.endsWith('/'))continue;if(flags&1)throw new Error(`Encrypted ZIP entry is not supported: ${name}`);if(![0,8].includes(method))throw new Error(`Unsupported ZIP compression method for ${name}`);
    total+=size;if(size>60*1024*1024||total>90*1024*1024)throw new Error('The expanded project is too large (90 MB maximum).');
    if(local+30>zip.length||zip.readUInt32LE(local)!==0x04034b50)throw new Error(`Damaged ZIP file entry: ${name}`);
    const localName=zip.readUInt16LE(local+26),localExtra=zip.readUInt16LE(local+28),start=local+30+localName+localExtra,end=start+compressed;if(end>zip.length)throw new Error(`Truncated ZIP file entry: ${name}`);
    const packed=zip.subarray(start,end);let content;try{content=method===0?Buffer.from(packed):zlib.inflateRawSync(packed,{maxOutputLength:60*1024*1024})}catch{throw new Error(`Could not decompress ${name}`)}if(content.length!==size)throw new Error(`Unexpected size for ${name}`);if(crc32(content)!==expectedCrc)throw new Error(`ZIP checksum failed for ${name}`);
    entries.push({name,content});
  }
  if(!entries.length)throw new Error('The ZIP archive has no files.');
  const clean=entries.filter(e=>!e.name.split('/').some(p=>p==='..'||p==='.')&&!e.name.startsWith('/')&&!e.name.includes(':')&&!e.name.split('/').includes('__MACOSX')&&!e.name.endsWith('/.DS_Store'));
  if(!clean.length)throw new Error('The ZIP contains no usable project files.');
  const firsts=clean.map(e=>e.name.split('/')[0]);if(firsts.every(x=>x===firsts[0])&&clean.every(e=>e.name.includes('/'))){for(const e of clean)e.name=e.name.slice(firsts[0].length+1)}
  const files={};const textExt=new Set(['.tex','.bib','.sty','.cls','.bst','.txt','.md','.csv','.json','.xml','.yaml','.yml','.rtex','.tikz','.pgf','.html','.svg','.cfg','.def','.clo','.ins','.dtx','.sh','.py','.r','.m','.dat','.bbl','.toc','.4ht','.ldf','.fd','.ist','.sed','.lua','.lbx','.cbx','.bbx']);
  for(const e of clean){const name=safeName(e.name);if(!name||name.split('/').some(p=>!p||p==='.'||p==='..'))continue;const ext=path.extname(name).toLowerCase();const text=e.content.toString('utf8');const looksText=!e.content.includes(0)&&!text.includes('\uFFFD')&&!/[\x01-\x08\x0b\x0c\x0e-\x1f]/.test(text);if(textExt.has(ext)||looksText){if(looksText)files[name]=text;else files[name]={encoding:'base64',data:e.content.toString('base64')}}else files[name]={encoding:'base64',data:e.content.toString('base64')}}
  if(!Object.keys(files).length)throw new Error('The ZIP contains no files Leaf can open.');return files;
}
function roomFile(id) { return path.join(DATA, `${id}.json`); }
function getRoom(id) {
  if (!safeRoom(id)) return null;
  if (rooms.has(id)) return rooms.get(id);
  try { const room = JSON.parse(fs.readFileSync(roomFile(id), 'utf8')); room.comments ??= []; room.messages ??= []; room.suggestions ??= []; room.mainFile ??= ''; room.users = new Set(); rooms.set(id, room); return room; } catch { return null; }
}
function saveRoom(room) {
  const temp = `${roomFile(room.id)}.${process.pid}.tmp`;
  const saved = { id: room.id, name: room.name, files: room.files, active: room.active, mainFile: room.mainFile || '', comments: room.comments || [], messages: room.messages || [], suggestions: room.suggestions || [], updated: Date.now() };
  fs.writeFileSync(temp, JSON.stringify(saved)); fs.renameSync(temp, roomFile(room.id));
}
function json(res, status, data) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); }
function body(req) {
  return new Promise((resolve, reject) => { const chunks = []; let size = 0; req.on('data', c => { size += c.length; if (size > MAX_BODY) { reject(new Error('Request is too large.')); req.destroy(); } else chunks.push(c); }); req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new Error('Invalid JSON request.')); } }); req.on('error', reject); });
}
function serveFile(req, res, pathname) {
  const requested = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
  const file = path.resolve(ROOT, `.${requested}`);
  if (!file.startsWith(ROOT + path.sep) || file.startsWith(DATA)) return json(res, 404, { error: 'Not found' });
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) return json(res, 404, { error: 'Not found' });
    const types = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.wasm':'application/wasm','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.pdf':'application/pdf' };
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options':'nosniff', 'Cache-Control': path.basename(file)==='sw.js' ? 'no-cache' : 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
}
function parseSyncTexFile(syncPath, projectFiles) {
  try {
    const source = zlib.gunzipSync(fs.readFileSync(syncPath), { maxOutputLength: 32 * 1024 * 1024 }).toString('utf8');
    const names = Object.keys(projectFiles);
    const resolveInput = raw => {
      const normalized = raw.replace(/\\/g, '/').replace(/^\.\/+/, '');
      const fullPathMatch = names.find(name => { const projectPath = name.replace(/\\/g, '/'); return normalized === projectPath || normalized.endsWith(`/${projectPath}`); });
      if (fullPathMatch) return fullPathMatch;
      const candidates = [normalized, normalized.endsWith('.tex') ? '' : `${normalized}.tex`].filter(Boolean);
      for (const candidate of candidates) {
        const found = names.find(name => name.replace(/\\/g, '/') === candidate || name.replace(/\\/g, '/').endsWith(`/${candidate}`));
        if (found) return found;
      }
      const base = path.posix.basename(normalized);
      return names.find(name => path.posix.basename(name.replace(/\\/g, '/')) === base) || null;
    };
    const inputs = new Map();
    const records = [];
    let inContent = false, page = 0;
    for (const line of source.split(/\r?\n/)) {
      const input = line.match(/^Input:(\d+):(.*)$/);
      if (input) { const file = resolveInput(input[2]); if (file) inputs.set(Number(input[1]), file); continue; }
      if (line === 'Content:') { inContent = true; continue; }
      if (!inContent) continue;
      if (line === 'Postamble:') break;
      const pageMatch = line.match(/^\{(\d+)$/);
      if (pageMatch) { page = Number(pageMatch[1]); continue; }
      const record = line.match(/^(?:\[|[hvkgx]\s*)(\d+),(\d+):(-?\d+),(-?\d+)/);
      if (!record || !page || records.length >= 300000) continue;
      const file = inputs.get(Number(record[1]));
      if (file) records.push({ p:page, f:file, l:Number(record[2]), x:Number(record[3]), y:Number(record[4]) });
    }
    if (!records.length) return null;
    return zlib.gzipSync(Buffer.from(JSON.stringify({ records })), { level:6 });
  } catch { return null; }
}

function compileTex(payload, res) {
  let files, main;
  try { files = cleanFiles(payload.files); main = safeName(payload.main || 'main.tex'); if (!files[main]) throw new Error(`Main file “${main}” is not in the project.`); if (!main.toLowerCase().endsWith('.tex')) throw new Error('Choose a .tex main file.'); }
  catch (e) { return json(res, 400, { error: e.message }); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leaf-tex-'));
  for (const [name, content] of Object.entries(files)) { const target = path.join(dir, name); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, typeof content==='string'?content:Buffer.from(content.data,'base64')); }
  const args = ['--untrusted', '--keep-logs', '--synctex', '--outdir', dir];
  if (process.env.TECTONIC_OFFLINE === '1') args.push('--only-cached');
  args.push(main);
  const child = spawn(TECTONIC, args, { cwd: dir, windowsHide: true, shell: false, env:{...process.env,TECTONIC_CACHE_DIR:TEX_CACHE} });
  let output = '', settled = false;
  const finish = (status, result) => { if (settled) return; settled = true; clearTimeout(timer); fs.rm(dir, { recursive: true, force: true }, () => {}); if (!res.headersSent) json(res, status, result); };
  const timer = setTimeout(() => { child.kill(); finish(408, { error: 'Compilation exceeded 180 seconds. Check the TeX package set and compiler log.', log: output.slice(-12000) }); }, 180000);
  const capture = chunk => { output = (output + chunk.toString()).slice(-30000); };
  child.stdout.on('data', capture); child.stderr.on('data', capture);
  child.on('error', err => finish(503, { error: `Could not start Tectonic (${TECTONIC}). Install Tectonic or set TECTONIC_BIN.`, log: err.message }));
  child.on('close', code => {
    if (settled) return;
    const pdf = path.join(dir, path.basename(main).replace(/\.tex$/i, '') + '.pdf');
    if (code === 0 && fs.existsSync(pdf)) {
      const content = fs.readFileSync(pdf), syncPath = path.join(dir, path.basename(main).replace(/\.tex$/i, '') + '.synctex.gz');
      const syncData = fs.existsSync(syncPath) ? parseSyncTexFile(syncPath, files) : null;
      const headers = { 'Content-Type':'application/pdf', 'Content-Length':content.length, 'Cache-Control':'no-store', 'X-Compile-Log':Buffer.from(output.slice(-3000)).toString('base64') };
      if (syncData) {
        const id = crypto.randomBytes(16).toString('hex'); syncResults.set(id, syncData); headers['X-Synctex-Id'] = id;
        while (syncResults.size > 8) syncResults.delete(syncResults.keys().next().value);
        const expiry = setTimeout(() => syncResults.delete(id), 10 * 60 * 1000); expiry.unref?.();
      }
      res.writeHead(200, headers); res.end(content); settled = true; clearTimeout(timer); fs.rm(dir, { recursive: true, force: true }, () => {});
    }
    else finish(422, { error: process.env.TECTONIC_OFFLINE === '1' ? 'Tectonic could not compile using cached TeX packages. Install/cache the required packages, then retry.' : 'Tectonic could not compile this project. Check the compiler log.', log: output.slice(-12000) });
  });
}

function wsFrame(opcode, data) {
  const payload = Buffer.isBuffer(data) ? data : Buffer.from(data);
  let head; if (payload.length < 126) { head = Buffer.from([0x80 | opcode, payload.length]); }
  else if (payload.length < 65536) { head = Buffer.alloc(4); head[0]=0x80|opcode; head[1]=126; head.writeUInt16BE(payload.length,2); }
  else { head=Buffer.alloc(10); head[0]=0x80|opcode; head[1]=127; head.writeBigUInt64BE(BigInt(payload.length),2); }
  return Buffer.concat([head,payload]);
}
function send(ws, data) { if (!ws.destroyed && ws.readyState !== 3) ws.write(wsFrame(1, JSON.stringify(data))); }
function broadcast(room, data, except) { for (const ws of room.users) if (ws !== except) send(ws, data); }
function broadcastPresence(room) { broadcast(room, { type:'presence', users:[...room.users].map(ws=>ws.user).filter(Boolean) }); }
function cleanComments(entries, author='Writer') { return Array.isArray(entries) ? entries.slice(-1000).filter(c=>c&&typeof c==='object').map(c=>({id:String(c.id||crypto.randomUUID()).slice(0,80),file:String(c.file||'').slice(0,300),line:Math.max(1,Math.min(1000000,Number(c.line)||1)),text:String(c.text||'').slice(0,3000),author:String(c.author||author).slice(0,32),time:Number(c.time)||Date.now(),resolved:!!c.resolved})) : []; }
function cleanMessages(entries, author='Writer') { return Array.isArray(entries) ? entries.slice(-300).filter(m=>m&&typeof m==='object').map(m=>({id:String(m.id||crypto.randomUUID()).slice(0,80),text:String(m.text||'').slice(0,2000),author:String(m.author||author).slice(0,32),time:Number(m.time)||Date.now()})) : []; }
function cleanSuggestions(entries, author='Writer') { return Array.isArray(entries) ? entries.slice(-500).filter(s=>s&&typeof s==='object').map(s=>({id:String(s.id||crypto.randomUUID()).slice(0,80),file:String(s.file||'').slice(0,300),line:Math.max(1,Math.min(1000000,Number(s.line)||1)),start:Math.max(0,Math.min(12000000,Number(s.start)||0)),before:String(s.before||'').slice(0,4000),after:String(s.after||'').slice(0,4000),prefix:String(s.prefix||'').slice(-60),suffix:String(s.suffix||'').slice(0,60),author:String(s.author||author).slice(0,32),time:Number(s.time)||Date.now(),status:['open','accepted','rejected'].includes(s.status)?s.status:'open',resolvedBy:String(s.resolvedBy||'').slice(0,32),resolvedTime:Number(s.resolvedTime)||0})) : []; }
function handleMessage(ws, raw) {
  let msg; try { msg = JSON.parse(raw); } catch { return; }
  const room = ws.room;
  if (msg.type === 'join') { ws.user = { id: String(msg.id || crypto.randomUUID()), name: String(msg.name || 'Guest').slice(0,32) }; send(ws,{type:'state',room:{id:room.id,name:room.name,active:room.active,mainFile:room.mainFile||'',files:room.files,comments:room.comments||[],messages:room.messages||[],suggestions:room.suggestions||[]}}); broadcastPresence(room); return; }
  if (msg.type === 'edit' && ws.user && typeof msg.file === 'string' && typeof msg.content === 'string') {
    try { room.files = cleanFiles({ ...room.files, [msg.file]:msg.content }); room.active = msg.file; saveRoom(room); broadcast(room,{type:'edit',file:msg.file,content:msg.content,from:ws.user.id,name:ws.user.name},ws); } catch {}
  }
  if (msg.type === 'project' && ws.user) {
    try { room.files=cleanFiles(msg.files); room.active=room.files[msg.active]?msg.active:Object.keys(room.files)[0]; room.mainFile=room.files[msg.mainFile]&&String(msg.mainFile).toLowerCase().endsWith('.tex')?msg.mainFile:(room.files['main.tex']?'main.tex':''); room.name=String(msg.name||room.name).slice(0,80); if(Array.isArray(msg.comments))room.comments=cleanComments(msg.comments,ws.user.name); if(Array.isArray(msg.messages))room.messages=cleanMessages(msg.messages,ws.user.name); if(Array.isArray(msg.suggestions))room.suggestions=cleanSuggestions(msg.suggestions,ws.user.name); saveRoom(room); broadcast(room,{type:'project',room:{id:room.id,name:room.name,files:room.files,active:room.active,mainFile:room.mainFile,comments:room.comments||[],messages:room.messages||[],suggestions:room.suggestions||[]},from:ws.user.id},ws); } catch {}
  }
  if (msg.type === 'comments' && ws.user && Array.isArray(msg.comments)) { room.comments=cleanComments(msg.comments,ws.user.name);saveRoom(room);broadcast(room,{type:'comments',comments:room.comments,from:ws.user.id},ws); }
  if (msg.type === 'chat' && ws.user && typeof msg.text === 'string' && msg.text.trim()) { const entry={id:crypto.randomUUID(),text:msg.text.trim().slice(0,2000),author:ws.user.name,time:Date.now()};room.messages=[...(room.messages||[]),entry].slice(-300);saveRoom(room);broadcast(room,{type:'chat',entry},ws); }
}
function acceptWebSocket(req, socket, head, room) {
  const key = req.headers['sec-websocket-key']; if (!key) return socket.destroy();
  const accept = crypto.createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.room=room; socket.user=null; socket.readyState=1; room.users.add(socket); let buffered=Buffer.alloc(0);
  socket.on('data', data => {
    buffered=Buffer.concat([buffered,data]);
  while (buffered.length>=2) {
      const b0=buffered[0], b1=buffered[1], opcode=b0&15, masked=!!(b1&128); let len=b1&127, offset=2;
      if(len===126){if(buffered.length<4)return;len=buffered.readUInt16BE(2);offset=4}else if(len===127){if(buffered.length<10)return;const big=buffered.readBigUInt64BE(2);if(big>128n*1024n*1024n)return socket.destroy();len=Number(big);offset=10}
      const maskBytes=masked?4:0;if(buffered.length<offset+maskBytes+len)return;
      let payload=buffered.subarray(offset+maskBytes,offset+maskBytes+len);if(masked){payload=Buffer.from(payload);for(let i=0;i<len;i++)payload[i]^=buffered[offset+(i%4)]}
      buffered=buffered.subarray(offset+maskBytes+len);
      if(opcode===8){socket.end(wsFrame(8,payload));return}
      if(opcode===9){socket.write(wsFrame(10,payload));continue}
      if(opcode===1)handleMessage(socket,payload.toString('utf8'));
    }
  });
  socket.on('close',()=>{room.users.delete(socket);broadcastPresence(room)});
  socket.on('end',()=>{room.users.delete(socket);broadcastPresence(room)});
  socket.on('error',()=>{room.users.delete(socket);broadcastPresence(room)});
  if(head?.length)socket.emit('data',head);
}

const server=http.createServer(async(req,res)=>{
  let url;try{url=new URL(req.url,`http://${req.headers.host||'localhost'}`)}catch{return json(res,400,{error:'Bad URL'})}
  const syncMatch=url.pathname.match(/^\/api\/synctex\/([a-f0-9]{32})$/);
  if(req.method==='GET'&&syncMatch){const data=syncResults.get(syncMatch[1]);if(!data)return json(res,404,{error:'SyncTeX data has expired.'});res.writeHead(200,{'Content-Type':'application/gzip','Content-Length':data.length,'Cache-Control':'no-store'});return res.end(data)}
  if(req.method==='GET'&&url.pathname==='/api/status')return json(res,200,{ok:true,compiler:TECTONIC,offlineOnly:process.env.TECTONIC_OFFLINE==='1'});
  if(req.method==='POST'&&url.pathname==='/api/compile'){try{return compileTex(await body(req),res)}catch(e){return json(res,400,{error:e.message})}}
  if(req.method==='POST'&&url.pathname==='/api/export-zip'){try{const data=await body(req);const files=cleanFiles(data.files);const archive=makeZip(files);const filename=String(data.name||'Leaf project').replace(/[^a-z0-9_-]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,80)||'Leaf-project';res.writeHead(200,{'Content-Type':'application/zip','Content-Length':archive.length,'Content-Disposition':`attachment; filename="${filename}.zip"`,'Cache-Control':'no-store'});return res.end(archive)}catch(e){return json(res,400,{error:e.message})}}
  if(req.method==='POST'&&url.pathname==='/api/import-zip'){try{const archive=await rawBody(req);const files=parseZip(archive);const main=Object.keys(files).find(n=>n.toLowerCase()==='main.tex')||Object.keys(files).find(n=>n.toLowerCase().endsWith('.tex'))||Object.keys(files)[0];return json(res,200,{name:String(url.searchParams.get('name')||'Imported LaTeX project').slice(0,80),active:main,files})}catch(e){return json(res,400,{error:e.message})}}
  if(req.method==='POST'&&url.pathname==='/api/rooms'){
    try{const data=await body(req);const files=cleanFiles(data.files),mainFile=files[data.mainFile]&&String(data.mainFile).toLowerCase().endsWith('.tex')?data.mainFile:(files['main.tex']?'main.tex':'');const room={id:crypto.randomBytes(18).toString('hex'),name:String(data.name||'Shared project').slice(0,80),files,active:String(data.active||'main.tex'),mainFile,comments:cleanComments(data.comments),messages:cleanMessages(data.messages),suggestions:cleanSuggestions(data.suggestions),users:new Set()};if(!room.files[room.active])room.active=Object.keys(room.files)[0];rooms.set(room.id,room);saveRoom(room);return json(res,201,{id:room.id,room:{id:room.id,name:room.name,files:room.files,active:room.active,mainFile:room.mainFile,comments:room.comments,messages:room.messages,suggestions:room.suggestions}})}catch(e){return json(res,400,{error:e.message})}
  }
  const roomMatch=url.pathname.match(/^\/api\/rooms\/([a-f0-9]{36})$/);
  if(req.method==='GET'&&roomMatch){const room=getRoom(roomMatch[1]);return room?json(res,200,{id:room.id,name:room.name,files:room.files,active:room.active,mainFile:room.mainFile||'',comments:room.comments||[],messages:room.messages||[],suggestions:room.suggestions||[]}):json(res,404,{error:'This collaboration link has expired or is invalid.'})}
  if(req.method==='GET'&&url.pathname==='/favicon.ico'){res.writeHead(204);return res.end()}
  return serveFile(req,res,url.pathname);
});
server.on('upgrade',(req,socket,head)=>{let url;try{url=new URL(req.url,`http://${req.headers.host}`)}catch{return socket.destroy()}const origin=req.headers.origin;if(origin&&origin!==`${url.protocol}//${req.headers.host}`){socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');return socket.destroy()}const m=url.pathname.match(/^\/collab\/([a-f0-9]{36})$/);const room=m&&getRoom(m[1]);if(!room){socket.write('HTTP/1.1 404 Not Found\r\n\r\n');return socket.destroy()}acceptWebSocket(req,socket,head,room)});
server.listen(PORT,HOST,()=>console.log(`Leaf is running at http://${HOST}:${PORT}`));
