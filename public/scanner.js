import {L} from './language.js';
import {pairSecret} from './wire.js';

// Pairing invitations from the PC use its own URL and a fragment. Never follow a scanned URL.
export function pairingCode(input,origin) {
  if(typeof input!=='string'||input.length>512) return null;
  let code=input.trim();
  if(code.includes(':')||code.includes('#')) {
    let target;
    try {target=new URL(code);} catch {return null;}
    if(target.origin!==origin || !/^https?:$/.test(target.protocol) || target.username || target.password ||
       target.pathname!=='/' || target.search || !/^#pair=[A-Za-z0-9-]+$/.test(target.hash)) return null;
    code=target.hash.slice(6);
  }
  if(!/^[A-Za-z0-9\s-]+$/.test(code)) return null;
  try {pairSecret(code);} catch {return null;}
  return code.toUpperCase().replace(/[\s-]/g,'');
}

let qrModule;
async function decodeImage(image,width,height,maxSize,flip=false) {
  if(!width||!height) return '';
  const ratio=Math.min(1,maxSize/Math.max(width,height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width*ratio));
  canvas.height=Math.max(1,Math.round(height*ratio));
  try {
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    qrModule??=import('./vendor/jsqr.js').then(mod=>mod.default).catch(e=>{qrModule=null;throw e;});
    const decode=await qrModule;
    return decode(pixels.data,pixels.width,pixels.height,{inversionAttempts:flip?'attemptBoth':'dontInvert'})?.data||'';
  } finally {canvas.width=canvas.height=0;}
}

async function photoCode(file) {
  if(file.size>18*1024*1024 || !/^image\/(?:png|jpe?g|webp|gif|heic|heif|avif)$/i.test(file.type)) return '';
  const url=URL.createObjectURL(file);
  const img=new Image();
  try {
    await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url;});
    for(const size of [1152,1920]) {
      const code=await decodeImage(img,img.naturalWidth,img.naturalHeight,size,true);
      if(code||Math.max(img.naturalWidth,img.naturalHeight)<=size) return code;
    }
    return '';
  } finally {img.removeAttribute('src');URL.revokeObjectURL(url);}
}

export function setupScanner() {
  const get=id=>document.getElementById(id);
  const sheet=get('cameraSheet'),video=get('qrVideo'),input=get('code'),button=get('scanCode'),photo=get('qrPhoto');
  const message=get('scanResult'),hint=get('scanHint'),photoButton=get('scanPhoto');
  let gen=0,feed=null,tick=0,timeout=0;
  function result(text,error=false) {
    message.hidden=!text;
    message.textContent=text;
    message.classList.toggle('scanError',error);
  }
  function stop() {
    gen++;
    clearTimeout(tick);clearTimeout(timeout);
    const current=feed;feed=null;
    current?.getTracks().forEach(t=>t.stop());
    video.pause();video.srcObject=null;
    if(sheet.open) sheet.close();
    button.disabled=false;
    photoButton.disabled=false;
  }
  function fail(text) {stop();result(text,true);}
  function accept(raw) {
    const code=pairingCode(raw,location.origin);
    if(!code) return false;
    stop();
    input.value=code;
    get('pairError').hidden=true;
    result(L("Code captured. Check the device name, then pair this browser."));
    get('pairBtn').focus({preventScroll:true});
    get('pairBtn').scrollIntoView({block:'nearest',behavior:'instant'});
    return true;
  }
  async function camera() {
    stop();result('');get('pairError').hidden=true;
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia) {
      fail(L("Camera unavailable. Choose a photo of the QR code."));return;
    }
    const n=gen;
    button.disabled=true;
    hint.textContent=L("Allow camera access to start scanning.");
    sheet.showModal();
    timeout=setTimeout(()=>{if(n===gen) fail(L("Scan timed out. Try again or choose a photo."));},90000);
    try {
      const stream=await navigator.mediaDevices.getUserMedia({
        video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:960}},audio:false
      });
      if(n!==gen||!sheet.open||document.hidden) {
        stream.getTracks().forEach(t=>t.stop());
        if(n===gen) stop();
        return;
      }
      feed=stream;
      stream.getVideoTracks()[0]?.addEventListener('ended',()=>{
        if(n===gen) fail(L("The camera stopped. Try another scan."));
      },{once:true});
      video.muted=true;
      video.srcObject=stream;
      await video.play();
      if(n!==gen) return;
      hint.textContent=L("Fit the QR code on your computer inside the frame.");
      let frame=0;
      const scan=async()=>{
        if(n!==gen||!sheet.open) return;
        if(document.hidden) {stop();return;}
        try {
          if(video.readyState>=2) {
            frame++;
            const raw=await decodeImage(video,video.videoWidth,video.videoHeight,frame%5?768:1120,frame%5===0);
            if(n!==gen) return;
            if(raw) {
              if(accept(raw)) return;
              hint.textContent=L("This QR belongs to a different site. Scan the code on your computer.");
            } else if(frame===30) {
              hint.textContent=L("Enlarge the QR code or move a little closer.");
            }
          }
        } catch {
          if(n===gen) fail(L("Could not start scanning. Reload the app or choose a photo."));
          return;
        }
        if(n===gen) tick=setTimeout(scan,155);
      };
      scan();
    } catch(e) {
      if(n!==gen) return;
      if(e.name==='NotAllowedError'||e.name==='SecurityError') fail(L("Camera access is off. Enable it in settings or choose a photo."));
      else if(e.name==='NotFoundError') fail(L("No camera found. Choose a photo of the QR code."));
      else fail(L("Could not open the camera. Close other camera apps or choose a photo."));
    }
  }
  button.onclick=camera;
  get('cameraClose').onclick=stop;
  sheet.addEventListener('close',()=>{if(!sheet.open) stop();});
  sheet.addEventListener('cancel',stop);
  window.addEventListener('pagehide',stop);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&sheet.open) stop();});
  photoButton.onclick=()=>{stop();photo.value='';photo.click();};
  photo.onchange=async()=>{
    const file=photo.files?.[0];
    if(!file) return;
    stop();const n=gen;
    photo.value='';photoButton.disabled=true;
    result(L("Reading the QR code on this device…"));
    try {
      const code=await photoCode(file);
      if(n!==gen) return;
      if(!code) fail(L("No QR code found. Use a clear photo with the whole code visible."));
      else if(!accept(code)) fail(L("Choose a pairing QR from this site."));
    } catch {
      if(n===gen) fail(L("Could not read the photo. Try a PNG or JPEG image."));
    }
  };
  input.addEventListener('input',()=>{stop();result('');});
  get('pairForm').addEventListener('submit',()=>{stop();result('');});
}
