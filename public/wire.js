// Shared by the browser and the local connector. No code from this module runs on the relay.
const api = crypto.subtle;
const utf = new TextEncoder();
const text = new TextDecoder('utf-8', {fatal: true});
const EC = {name:'ECDH', namedCurve:'P-256'};
const label = 'codex-pocket/wire/1/';
export const GATE = /^[a-f0-9]{40}$/;

export function encode(bytes) {
  const input = new Uint8Array(bytes);
  let result = '';
  for (let i = 0; i < input.length; i += 0x4000)
    result += String.fromCharCode(...input.subarray(i, i + 0x4000));
  return btoa(result).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');
}
export function decode(str, length) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]+$/.test(str)) throw Error('invalid encoding');
  const bin = atob(str.replace(/-/g,'+').replace(/_/g,'/'));
  if (length && bin.length !== length) throw Error('invalid size');
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < out.length; i++) out[i] = bin.charCodeAt(i);
  if (length && encode(out) !== str) throw Error('noncanonical');
  return out;
}
export const random = (n = 32) => encode(crypto.getRandomValues(new Uint8Array(n)));
export const hash = async str => new Uint8Array(await api.digest('SHA-256', utf.encode(str)));
export const hex = bytes => Array.from(bytes,x => x.toString(16).padStart(2,'0')).join('');

export async function credential(secret) {
  const raw = decode(secret);
  if (![20,32].includes(raw.length)) throw Error('invalid credential');
  const gate = hex((await hash(label+'route/'+secret)).slice(0,20));
  const key = await api.importKey('raw',raw,{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  raw.fill(0);
  return {gate, key};
}

// 160 random bits represented by 32 unambiguous characters for manual pairing.
const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function pairCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)),x => alphabet[x&31]).join('');
}
export function pairSecret(code) {
  const s = code.toUpperCase().replace(/[\s-]/g,'').replace(/O/g,'0').replace(/[IL]/g,'1');
  if (s.length !== 32) throw Error('invalid pairing code');
  const out = [];
  let n=0, bits=0;
  for (const ch of s) {
    const i = alphabet.indexOf(ch);
    if (i < 0) throw Error('invalid pairing code');
    n = (n << 5) | i;
    bits += 5;
    if (bits >= 8) { bits -= 8; out.push((n >>> bits) & 255); }
  }
  return encode(out);
}
const mac = (key,msg) => api.sign('HMAC',key,utf.encode(label+msg));
async function verify(key,msg,proof) {
  if (!await api.verify('HMAC',key,decode(proof,32),utf.encode(label+msg))) throw Error('invalid proof');
}
async function ephemeral() {
  const keys = await api.generateKey(EC,false,['deriveBits']);
  return {privateKey:keys.privateKey, pub:encode(await api.exportKey('raw',keys.publicKey)),nonce:random()};
}
function checkHello(h) {
  if (!h || h.v!==1 || typeof h.pub!=='string' || h.pub.length!==87 ||
      typeof h.nonce!=='string' || h.nonce.length!==43 || typeof h.proof!=='string' || h.proof.length!==43)
    throw Error('invalid hello');
  decode(h.nonce,32);
  decode(h.pub,65);
}
function transcript(gate,a,b) {
  return [gate,a.pub,a.nonce,...(b ? [b.pub,b.nonce] : [])].join('.');
}

export async function offer({gate,key}) {
  const a = await ephemeral();
  const proof = encode(await mac(key,'host/'+transcript(gate,a)));
  let used = false;
  return {
    hello: {v:1,pub:a.pub,nonce:a.nonce,proof},
    async finish(b) {
      if (used) throw Error('already used');
      used=true;
      checkHello(b);
      const t = transcript(gate,a,b);
      await verify(key,'client/'+t,b.proof);
      return session(true,key,a.privateKey,b.pub,t);
    }
  };
}
export async function answer({gate,key},a) {
  checkHello(a);
  await verify(key,'host/'+transcript(gate,a),a.proof);
  const b = await ephemeral();
  const t = transcript(gate,a,b);
  const proof = encode(await mac(key,'client/'+t));
  const channel = await session(false,key,b.privateKey,a.pub,t);
  return {hello:{v:1,pub:b.pub,nonce:b.nonce,proof},channel};
}

async function session(host,key,local,remote,t) {
  const peer = await api.importKey('raw',decode(remote,65),EC,false,[]);
  const dh = await api.deriveBits({name:'ECDH',public:peer},local,256);
  const ikm = await api.importKey('raw',dh,'HKDF',false,['deriveKey']);
  new Uint8Array(dh).fill(0);
  const salt = await mac(key,'keys/'+t);
  // Fresh traffic keys per connection and direction. Ordered frames use implicit 96-bit IVs.
  const derive = (direction,usage) => api.deriveKey({
    name:'HKDF',hash:'SHA-256',salt,info:utf.encode(label+direction)
  },ikm,{name:'AES-GCM',length:256},false,[usage]);
  const [tx,rx] = await Promise.all([derive(host?'out':'in','encrypt'),derive(host?'in':'out','decrypt')]);
  let sendSeq = 0, recvSeq = 0;
  function params(seq) {
    if (seq >= 0xffffffff) throw Error('session expired');
    const iv = new Uint8Array(12);
    new DataView(iv.buffer).setUint32(8,seq);
    return {name:'AES-GCM',iv,tagLength:128};
  }
  return {
    async seal(message) {
      const body=utf.encode(JSON.stringify(message));
      return encode(await api.encrypt(params(++sendSeq),tx,body));
    },
    async open(frame) {
      const data = await api.decrypt(params(++recvSeq),rx,decode(frame));
      return JSON.parse(text.decode(data));
    }
  };
}
