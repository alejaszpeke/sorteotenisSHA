import json, sys, base64
from playwright.sync_api import sync_playwright
photos=json.load(open('/home/claude/app/test/photos.json'))
LOGO=open('/home/claude/work/logo_b64.txt').read()
H=json.load(open('/home/claude/app/seed_history.json'))
def res(date,turno,label,theme):
    for s in H:
        if s['date']==date and s['turno']==turno: return dict(label=label,theme=theme,matches=s['matches'],descansa=s['descansa'])
cases={'sab_28':res('2026-11-28','SAB_AM','Sábado Mañana','clay'),'dom_22_am':res('2026-11-22','DOM_AM','Domingo Mañana','grass'),'dom_22_pm':res('2026-11-22','DOM_PM','Domingo Tarde','grass'),'lun_23':res('2026-11-23','LUN','Lunes','clay'),'sab_21':res('2026-11-21','SAB_AM','Sábado Mañana','clay')}
cases['sab_pm_blue']=dict(label='Sábado Tarde',theme='blue',matches=res('2026-11-14','SAB_PM','x','x')['matches'],descansa=[])
html="""<html><head><style>
@font-face{font-family:'Big Shoulders Display';font-weight:700;src:url('file:///mnt/skills/examples/canvas-design/canvas-fonts/BigShoulders-Bold.ttf')}
@font-face{font-family:'Instrument Sans';font-weight:700;src:url('file:///mnt/skills/examples/canvas-design/canvas-fonts/InstrumentSans-Bold.ttf')}
@font-face{font-family:'Instrument Sans';font-weight:400;src:url('file:///mnt/skills/examples/canvas-design/canvas-fonts/InstrumentSans-Regular.ttf')}
</style></head><body><canvas id=c></canvas></body></html>"""
open('/tmp/t.html','w').write(html)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--allow-file-access-from-files','--no-sandbox'])
    pg=b.new_page(); pg.goto('file:///tmp/t.html'); pg.add_script_tag(path='/home/claude/app/Flyer.js')
    pg.evaluate("""async()=>{await Promise.all([document.fonts.load("700 40px 'Big Shoulders Display'"),document.fonts.load("700 20px 'Instrument Sans'"),document.fonts.load("400 20px 'Instrument Sans'")])}""")
    for k,v in cases.items():
        data=pg.evaluate("""async([v,photos,logo])=>{const imgs={};const L=await new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.src=logo});await Promise.all(Object.entries(photos).map(([n,u])=>new Promise(r=>{const i=new Image();i.onload=()=>{imgs[n]=i;r()};i.src=u})));
          const c=document.getElementById('c');TennisFlyer.render(c,v,{photos:imgs,logo:L});return c.toDataURL('image/png')}""",[v,photos,LOGO])
        open(f'/tmp/js_{k}.png','wb').write(base64.b64decode(data.split(',')[1])); print('ok',k)
    b.close()
