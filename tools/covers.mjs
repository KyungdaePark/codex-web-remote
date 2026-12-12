// Lay out unmodified browser captures as a product shot. The files are also available full-size.
import fs from 'node:fs';
const png=path=>'data:image/png;base64,'+fs.readFileSync(path).toString('base64');
const logo='data:image/svg+xml;base64,'+fs.readFileSync('public/icon.svg').toString('base64');
export async function renderCovers(browser,out) {
  const desktop=png(out+'desktop.png'),phone=png(out+'models.png');
  for (const compact of [false,true]) {
    const width=compact?1280:1780,height=compact?640:1090;
    const page=await browser.newPage({viewport:{width,height}});
    const lines=Array.from({length:13},(_,i)=>
      '<path fill="none" stroke="#bde8c4" stroke-width="1.3" stroke-opacity="'+(.16-i*.009)+'" d="M 890 -100 Q '+(1180+i*44)+' 210 1330 270 C 1800 430 1300 920 1950 '+(890+i*27)+'"/>').join('');
    const css=[
      '*{box-sizing:border-box}body{margin:0;height:100vh;color:#f8fbf3;overflow:hidden;background:radial-gradient(ellipse at 92% 12%,#28564c 0,transparent 47%),radial-gradient(ellipse at 14% 115%,#297f69 0,transparent 58%),#0b2928;font-family:"Liberation Sans",Arial,sans-serif}',
      'svg{position:absolute;inset:0;width:100%;height:100%}header{position:absolute;top:56px;left:65px;display:flex;align-items:center;gap:29px}.icon{width:99px;border-radius:25px;border:1px solid #73978e;background:#113e39;box-shadow:inset 0 1px #ffffff26,0 12px 26px #08221b38}',
      'h1{margin:0;font-size:70px;font-weight:700;letter-spacing:-3.8px;line-height:1.04}h1 span{font-weight:400}p{margin:10px 0 0;font-size:28px;letter-spacing:-.6px;color:#cfe5d8}',
      '.desktop{position:absolute;left:65px;top:210px;width:1360px;border-radius:24px;overflow:hidden;background:white;box-shadow:0 25px 80px #00120d77,0 0 0 1px #ffffffba}.desktop img{width:100%;display:block}',
      '.cap{display:flex;align-items:center;gap:8px;padding-left:21px;height:38px;background:#f2f4f6;border-bottom:1px solid #e6e7e8}.cap i{width:11px;height:11px;border-radius:50%;background:#f17a70}.cap i:nth-child(2){background:#f6c254}.cap i:nth-child(3){background:#6bc76b}',
      '.mobile{position:absolute;width:408px;padding:12px;right:65px;bottom:40px;border-radius:48px;overflow:hidden;background:#101516;box-shadow:0 23px 65px #001a147a,0 0 0 2.5px #9cafa8,0 0 0 6px #142d27}.mobile img{display:block;width:100%;border-radius:46px}',
      '.mobile:before{content:"";height:17px;display:block}.mobile img{border-radius:28px 28px 42px 42px}',
      compact?'header{left:56px;top:176px;display:block;width:534px}.icon{width:79px}h1{font-size:66px;margin:30px 0 0}p{font-size:27px;line-height:1.35;width:455px;text-wrap:balance}.desktop{display:none}.mobile{right:110px;top:52px;bottom:auto;width:445px}':''
    ].join('\n');
    await page.setContent('<!doctype html><style>'+css+'</style><svg viewBox="0 0 1780 1090" preserveAspectRatio="xMidYMid slice">'+lines+'</svg><header><img class="icon" src="'+logo+'"><div><h1>Codex <span>Pocket</span></h1><p>Steer local Codex sessions from your phone.</p></div></header><div class="desktop"><div class="cap"><i></i><i></i><i></i></div><img src="'+desktop+'"></div><div class="mobile"><img src="'+(compact?png(out+'phone.png'):phone)+'"></div>');
    await page.evaluate(()=>Promise.all(Array.from(document.images,image=>image.decode())));
    await page.screenshot({path:compact?'docs/social-preview.png':out+'overview.png'});
    await page.close();
  }
}
