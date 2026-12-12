// The relay knows connection routing IDs only. It has no pairing or device keys.
import { DurableObject } from 'cloudflare:workers';
const GATE = /^[0-9a-f]{40}$/;
const SUBPROTO = /^cp1,\s*gate\.([0-9a-f]{40})$/;
const LIMIT = 24;
const fail = (status=403) => new Response(null,{status,headers:{'Cache-Control':'no-store'}});
const encode = new TextEncoder();

async function authorized(request,env) {
  const auth = request.headers.get('Authorization') || '';
  if (!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth) || !/^[a-f0-9]{64}$/.test(env.HOST_SHA256||'')) return false;
  const data = await crypto.subtle.digest('SHA-256',encode.encode(auth.slice(7)));
  const digest = Array.from(new Uint8Array(data),x=>x.toString(16).padStart(2,'0')).join('');
  return crypto.subtle.timingSafeEqual(encode.encode(env.HOST_SHA256),encode.encode(digest));
}
const assets = new Set(['/','/app.js','/language.js','/scanner.js','/vendor/jsqr.js','/vendor/jsqr.LICENSE.txt','/history.js','/models.js','/session.js','/format.js','/wire.js','/app.css','/icon.svg','/icon-192.png','/icon-512.png','/app.webmanifest']);
export default {
  async fetch(req,env) {
    const url=new URL(req.url);
    if (url.search || !['GET','HEAD'].includes(req.method)) return fail(404);
    if (url.pathname==='/v1/host' || url.pathname==='/v1/device') {
      if (req.method!=='GET' || req.headers.get('Upgrade')?.toLowerCase()!=='websocket') return fail(404);
      if (url.pathname==='/v1/host') {
        if (req.headers.has('Origin') || !(await authorized(req,env))) return fail();
      } else if (req.headers.get('Origin')!==url.origin || !SUBPROTO.test(req.headers.get('Sec-WebSocket-Protocol')||'')) {
        return fail();
      }
      const id=env.RELAY.idFromName('single');
      return env.RELAY.get(id).fetch(req);
    }
    if(url.pathname==='/robots.txt') return new Response("User-agent: *\nDisallow: /\n");
    if(!assets.has(url.pathname)) return fail(404);
    const res = await env.ASSETS.fetch(req);
    if (!res.ok) return fail(404);
    const out = new Response(res.body,res);
    const ws = (url.protocol==='https:'?'wss://':'ws://')+url.host;
    const headers={
      'Cache-Control':'no-store',
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self' "+ws+"; manifest-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
      'X-Frame-Options':'DENY', 'X-Content-Type-Options':'nosniff',
      'X-Robots-Tag':'noindex, nofollow, noarchive, nosnippet',
      'Cross-Origin-Opener-Policy':'same-origin', 'Cross-Origin-Resource-Policy':'same-origin',
      'Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(self), microphone=(), geolocation=(), usb=(), payment=()',
      'Strict-Transport-Security':'max-age=31536000'
    };
    for(const [k,v] of Object.entries(headers)) out.headers.set(k,v);
    return out;
  }
};

function send(socket,obj) {
  if (socket?.readyState!==1) return false;
  try { socket.send(JSON.stringify(obj)); return true; } catch { return false; }
}
function close(ws,code=4001) {
  try {ws.close(code,'');} catch {}
}
export class PocketRelay extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'));
  }
  sockets(tag) { return this.ctx.getWebSockets(tag).filter(s=>s.readyState===1); }
  host() { return this.sockets('host')[0]; }
  peers() { return this.sockets('client'); }
  fetch(req) {
    const host = new URL(req.url).pathname==='/v1/host';
    const [front,back] = Object.values(new WebSocketPair());
    const headers = {};
    if(host) {
      for (const s of this.ctx.getWebSockets()) close(s,4011);
      this.ctx.acceptWebSocket(back,['host']);
      back.serializeAttachment({role:'host',routes:[]});
    } else {
      const gate = SUBPROTO.exec(req.headers.get('Sec-WebSocket-Protocol')||'')?.[1];
      const h=this.host();
      if(!gate||!h?.deserializeAttachment().routes.includes(gate)) return fail();
      const clients=this.peers();
      if(clients.length>=LIMIT || clients.filter(s=>s.deserializeAttachment().gate===gate).length>=6) return fail(429);
      const sid=crypto.randomUUID();
      headers['Sec-WebSocket-Protocol']='cp1';
      this.ctx.acceptWebSocket(back,['client',sid]);
      back.serializeAttachment({role:'client',gate,sid});
      if(!send(h,{op:'open',sid,gate})) close(back,4011);
    }
    return new Response(null,{status:101,webSocket:front,headers});
  }
  webSocketMessage(ws,message) {
    try {
      const meta=ws.deserializeAttachment();
      if(typeof message!=='string') return close(ws);
      if(meta.role==='client') {
        if(message.length>65536) return close(ws);
        if(!send(this.host(),{op:'frame',sid:meta.sid,body:message})) close(ws,4011);
        return;
      }
      if(message.length>1300000 || ws!==this.host()) return close(ws);
      const m=JSON.parse(message);
      if(m.op==='allow' && Array.isArray(m.routes) && m.routes.length<=LIMIT &&
         m.routes.every(x=>typeof x==='string' && GATE.test(x))) {
        ws.serializeAttachment({role:'host',routes:m.routes});
        for(const s of this.peers()) if(!m.routes.includes(s.deserializeAttachment().gate)) close(s,4004);
        send(ws,{op:'ready',rev:m.rev});
        return;
      }
      if(typeof m.sid!=='string' || !/^[a-f0-9-]{36}$/.test(m.sid)) return;
      const peer=this.sockets(m.sid)[0];
      if(!peer) return;
      if(m.op==='close') close(peer,m.revoked?4004:4003);
      else if(m.op==='frame' && typeof m.body==='string') peer.send(m.body);
    } catch { close(ws); }
  }
  webSocketClose(ws,code) {
    const info=ws.deserializeAttachment();
    if(info?.role==='client') send(this.host(),{op:'close',sid:info.sid});
    if(info?.role==='host' && !this.host()) for(const s of this.peers()) close(s,4011);
    if(code!==1006) try {ws.close();} catch {}
  }
  webSocketError(ws) { close(ws,4011); }
}
