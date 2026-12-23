import http from 'node:http';
import { xirsysProvider } from './relay.mjs';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('./public/', import.meta.url));
const token = () => randomBytes(24).toString('base64url');
export function createApp({iceServers = [], iceProvider = async()=>iceServers, testCode = '', ttl = 3600000} = {}) {
  const rooms = new Map(), rates = new Map();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [id,r] of rooms) if (r.expires < now) rooms.delete(id);
    for (const [ip,r] of rates) if (r.until < now) rates.delete(ip);
  }, 30000).unref();
  const server = http.createServer(async (req,res) => {
    const reply = (status,data) => {res.writeHead(status, {'Content-Type':'application/json'});res.end(JSON.stringify(data));};
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Permissions-Policy','camera=(self), microphone=(self), geolocation=()');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; media-src 'self' blob:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const url = new URL(req.url,'http://localhost');
      if (req.method === 'GET' && ['/', '/app.js','/style.css'].includes(url.pathname)) {
        const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
        return res.end(await readFile(root+file));
      }
      if(req.method==='GET' && url.pathname==='/health')return reply(200,{ok:true});
      if (!url.pathname.startsWith('/api/')) return reply(404,{error:'Not found'});
      if (req.headers.origin && req.headers.origin !== `https://${req.headers.host}` && req.headers.origin !== `http://${req.headers.host}`) return reply(403,{error:'Origin rejected'});
      if (!['GET','POST'].includes(req.method)) return reply(405,{error:'Method not allowed'});
      let body = {};
      if (req.method === 'POST') {
        if (!req.headers['content-type']?.startsWith('application/json')) return reply(415,{error:'JSON required'});
        let raw = '';
        for await (const chunk of req) {raw += chunk; if (Buffer.byteLength(raw)>65536) return reply(413,{error:'Message too large'});}
        try {body = JSON.parse(raw || '{}');} catch {return reply(400,{error:'Invalid JSON'});}
        if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400,{error:'Invalid body'});
      }
      if (url.pathname === '/api/rooms' && req.method === 'POST') {
        const ip=req.socket.remoteAddress;
        let rate=rates.get(ip); if (!rate || rate.until<Date.now()) {rate={count:0,until:Date.now()+60000};rates.set(ip,rate);}
        if (++rate.count>10 || rooms.size>=200) return reply(429,{error:'Please wait before creating another call'});
        if(testCode && body.testCode!==testCode)return reply(403,{error:'Enter your private test code to create a call'});
        if (!['audio','video'].includes(body.mode)) return reply(400,{error:'Choose voice or video'});
        const id=token(), host=token(), invite=token();
        rooms.set(id,{host,invite,guest:null,mode:body.mode,expires:Date.now()+ttl,queues:{host:[],guest:[]},iceRequests:{host:0,guest:0},ended:false});
        return reply(201,{room:id,token:host,invite,mode:body.mode});
      }
      const match=url.pathname.match(/^\/api\/rooms\/([\w-]+)\/(join|events|signal|leave|ice)$/);
      if (!match) return reply(404,{error:'Not found'});
      const [,id,action]=match, r=rooms.get(id);
      if (!r || r.expires<Date.now()) return reply(410,{error:'This invitation has expired. Ask for a new call link.'});
      const auth=req.headers.authorization?.replace(/^Bearer /,'');
      if (action==='join' && req.method==='POST') {
        if (auth!==r.invite) return reply(403,{error:'Invalid invitation'});
        if (r.ended || r.guest) return reply(409,{error:'This call invitation has already been used'});
        r.guest=token();r.queues.host.push({type:'ready'});
        return reply(200,{token:r.guest,mode:r.mode});
      }
      const role=auth===r.host?'host':r.guest && auth===r.guest?'guest':null;
      if (!role) return reply(403,{error:'Not authorized'});
      const other=role==='host'?'guest':'host';
      if(action==='ice' && req.method==='POST'){
        if(r.ended)return reply(410,{error:'Call ended'});
        if(++r.iceRequests[role]>8)return reply(429,{error:'Relay request limit reached. Start a new call.'});
        try{return reply(200,{iceServers:await iceProvider()});}
        catch{return reply(503,{error:'Free calling relay unavailable. Check the account setup and remaining free allowance.'});}
      }
      if (action==='events' && req.method==='GET') return reply(200,{events:r.queues[role].splice(0)});
      if (action==='leave' && req.method==='POST') {r.ended=true;r.queues[other]=[{type:'ended'}];return reply(200,{ok:true});}
      if (action==='signal' && req.method==='POST') {
        if (r.ended) return reply(410,{error:'Call ended'});
        if (!r.guest) return reply(409,{error:'Waiting for the other person'});
        if (!['offer','answer','candidate'].includes(body.type)) return reply(400,{error:'Invalid signal'});
        if ((body.type==='offer' && role!=='host') || (body.type==='answer' && role!=='guest')) return reply(403,{error:'Invalid call role'});
        if (body.type==='candidate' ? !body.data || typeof body.data.candidate!=='string' : !body.data || body.data.type!==body.type || typeof body.data.sdp!=='string') return reply(400,{error:'Invalid signal data'});
        if (r.queues[other].length>=512) return reply(429,{error:'Call message limit reached'});
        r.queues[other].push({type:body.type,data:body.data});return reply(200,{ok:true});
      }
      reply(405,{error:'Method not allowed'});
    } catch { if (!res.headersSent) reply(500,{error:'Server error'}); else res.end(); }
  });
  server.on('close',()=>clearInterval(timer));
  server.requestTimeout=15000;server.headersTimeout=10000;
  return server;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const iceServers=JSON.parse(process.env.ICE_SERVERS_JSON || '[]');
  if (!Array.isArray(iceServers)) throw new Error('ICE_SERVERS_JSON must be an array');
  const configured=Boolean(process.env.XIRSYS_IDENT || process.env.XIRSYS_SECRET || process.env.XIRSYS_CHANNEL);
  const testCode=process.env.TEST_ACCESS_CODE || '';
  if(process.env.NODE_ENV==='production' && testCode.length<16)throw Error('Production requires TEST_ACCESS_CODE of at least 16 characters');
  if(process.env.NODE_ENV==='production' && !configured)throw Error('Configure Xirsys for the hosted phone test');
  const iceProvider=configured?xirsysProvider({ident:process.env.XIRSYS_IDENT,secret:process.env.XIRSYS_SECRET,channel:process.env.XIRSYS_CHANNEL}):async()=>iceServers;
  const server=createApp({iceServers,iceProvider,testCode});
  server.listen(Number(process.env.PORT||8080),process.env.HOST||'127.0.0.1',()=>console.log('Swapnil Call listening on port '+server.address().port));
}
