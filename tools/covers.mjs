// Product frames around real screenshots. The reserved .example address is illustrative.
import fs from 'node:fs';
const png=path=>'data:image/png;base64,'+fs.readFileSync(path).toString('base64');
const logo='data:image/svg+xml;base64,'+fs.readFileSync('public/icon.svg').toString('base64');
export async function renderCovers(browser,out) {
  const desktop=png(out+'desktop.png'),phone=png(out+'models.png');
  for (const compact of [false,true]) {
    const width=compact?1280:1780,height=compact?640:1140;
    const page=await browser.newPage({viewport:{width,height}});
    const lines=Array.from({length:16},(_,i)=>
      '<path fill="none" stroke="#bde8c4" stroke-width="1.3" stroke-opacity="'+(.16-i*.009)+'" d="M 890 -100 Q '+(1180+i*44)+' 210 1330 270 C 1800 430 1300 920 1950 '+(890+i*27)+'"/>').join('');
    const css=[
      '*{box-sizing:border-box}body{margin:0;height:100vh;color:#f8fbf3;overflow:hidden;background:radial-gradient(ellipse at 90% 12%,#28564c 0,transparent 47%),radial-gradient(ellipse at 14% 115%,#297f69 0,transparent 58%),#0b2928;font-family:"Liberation Sans",Arial,sans-serif}',
      '.pattern{position:absolute;inset:0;width:100%;height:100%}header{position:absolute;top:42px;left:64px;display:flex;align-items:center;gap:28px}.icon{width:96px;border-radius:24px;border:1px solid #73978e;background:#113e39;box-shadow:inset 0 1px #ffffff26,0 12px 26px #08221b38}',
      'h1{margin:0;font-size:68px;font-weight:700;letter-spacing:-3.1px;line-height:1.04}h1 span{font-weight:400}p{margin:10px 0 0;font-size:28px;letter-spacing:-.52px;color:#d2e8de}',
      '.desktop{position:absolute;left:64px;top:186px;width:1450px;border-radius:23px;overflow:hidden;background:white;box-shadow:0 23px 88px #00120d66,0 0 0 1px #ffffffba}.screen{width:100%;display:block}',
      '.tabs,.tab,.address,.url{display:flex;align-items:center}.tabs{gap:8px;padding:6px 20px 0;height:36px;background:#e3e8ec;color:#434951}.tabs i{width:11px;height:11px;border-radius:50%;background:#f17a70;transform:translateY(-3px)}.tabs i:nth-child(2){background:#f6c254}.tabs i:nth-child(3){background:#6bc76b}.tab{background:#f9fafb;align-self:stretch;gap:10px;border-radius:11px 11px 0 0;margin-left:14px;padding:0 14px;font-size:14px}.tab img{width:16px}.tab b{margin-left:49px;font-weight:400;font-size:17px}.tabs>span{font-size:21px;margin-left:6px}',
      '.address{height:42px;padding:0 19px;gap:15px;color:#485159;background:#f9fafb;border-bottom:1px solid #e2e6e9}.address svg{width:17px;height:17px;stroke:currentColor;stroke-width:1.7;fill:none;stroke-linejoin:round;stroke-linecap:round}.url{height:29px;background:#e9edf0;flex:1;border-radius:20px;padding:0 16px;gap:9px;font-size:14px}.url svg{width:14px;color:#28604b}.address>svg:nth-child(2){opacity:.45}.address b{font-size:17px}',
      '.mobile{position:absolute;width:338px;padding:10px;right:57px;bottom:31px;border-radius:41px;overflow:hidden;background:#101516;box-shadow:0 23px 65px #001a147a,0 0 0 2px #9cafa8,0 0 0 5px #142d27}.mobile img{display:block;width:100%;border-radius:23px 23px 34px 34px}.mobile:before{content:"";height:13px;display:block}',
      compact?'header{left:46px;top:137px;display:block;width:400px}.icon{width:80px}h1{font-size:60px;line-height:1.02;margin-top:25px;letter-spacing:-2.3px}h1 span{display:block}p{font-size:23px;line-height:1.4;width:340px;margin-top:20px}.desktop{left:437px;top:64px;transform:scale(.551);transform-origin:top left}.mobile{display:none}':''
    ].join('\n');
    const line=d=>'<svg viewBox="0 0 24 24"><path d="'+d+'"/></svg>';
    const toolbar='<div class="tabs"><i></i><i></i><i></i><div class="tab"><img src="'+logo+'">Codex Web Remote<b>×</b></div><span>+</span></div>'+
      '<div class="address">'+line('M20 12H4m7-7-7 7 7 7')+line('M4 12h16m-7-7 7 7-7 7')+line('M20 11a8 8 0 1 0-2.4 6.6M20 5v6h-6')+
      '<div class="url">'+line('M5 10h14v10H5zM8 10V7a4 4 0 0 1 8 0v3')+'codex.example</div><b>⋮</b></div>';
    await page.setContent('<!doctype html><style>'+css+'</style><svg class="pattern" viewBox="0 0 1780 1140" preserveAspectRatio="xMidYMid slice">'+lines+'</svg><header><img class="icon" src="'+logo+'"><div><h1>Codex <span>Web Remote</span></h1><p>Browser-based remote control for your local Codex CLI.</p></div></header><div class="desktop">'+toolbar+'<img class="screen" src="'+desktop+'"></div><div class="mobile"><img src="'+phone+'"></div>');
    await page.evaluate(()=>Promise.all(Array.from(document.images,image=>image.decode())));
    await page.screenshot({path:compact?'docs/social-preview.png':out+'overview.png'});
    await page.close();
  }
}
