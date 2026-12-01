import json, urllib.request
from playwright.sync_api import sync_playwright
def post(u,d): return json.load(urllib.request.urlopen(urllib.request.Request('http://localhost:8765'+u,json.dumps(d).encode())))
FONTS="""@font-face{font-family:'Big Shoulders Display';font-weight:700;src:url('file:///mnt/skills/examples/canvas-design/canvas-fonts/BigShoulders-Bold.ttf')}
@font-face{font-family:'Instrument Sans';font-weight:700;src:url('file:///mnt/skills/examples/canvas-design/canvas-fonts/InstrumentSans-Bold.ttf')}
@font-face{font-family:'Instrument Sans';font-weight:400;src:url('file:///mnt/skills/examples/canvas-design/canvas-fonts/InstrumentSans-Regular.ttf')}"""
INIT="window.__MOCK_API=req=>fetch('/api',{method:'POST',body:JSON.stringify(req)}).then(r=>r.json());"
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--allow-file-access-from-files'])
    ctx=b.new_context(viewport={'width':390,'height':780},device_scale_factor=2); ctx.add_init_script(INIT)
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: m.type=='error' and errs.append(m.text))
    pg.goto('http://localhost:8765/'); pg.add_style_tag(content=FONTS); pg.wait_for_selector('.modal')
    pg.screenshot(path='/tmp/e_1_who.png')
    pg.click('text=Ale Chueke'); pg.wait_for_timeout(300)
    pg.click('text=Anotarme >> nth=1') if False else None
    btns=pg.locator('.card button:has-text("Anotarme")'); print('turnos',btns.count()); btns.nth(0).click(); pg.wait_for_timeout(400); btns.nth(2).click() if btns.count()>2 else None; pg.wait_for_timeout(400)
    # anotar a varios via API
    for n in ['Ale Sz.','Gastón Perel','Alejandro Yusefoff','Fabian Aronowicz','Ariel Caire']:
        post('/api',{'action':'register','turno':'SAB_AM','name':n}); post('/api',{'action':'register','turno':'DOM_AM','name':n})
    pg.reload(); pg.add_style_tag(content=FONTS); pg.wait_for_timeout(600); pg.screenshot(path='/tmp/e_2_reg.png',full_page=True)
    # admin
    pg.click('nav >> text=Admin'); pg.fill('input[type=password]','1234'); pg.click('text=Entrar'); pg.wait_for_timeout(600); pg.screenshot(path='/tmp/e_3_admin.png',full_page=True)
    # cierre y tick
    post('/now',['2026-12-02',22,5]); print(post('/tick',{}))
    pg.reload(); pg.add_style_tag(content=FONTS); pg.wait_for_timeout(500); pg.click('nav >> text=Sorteo'); pg.wait_for_timeout(1500); pg.screenshot(path='/tmp/e_4_sorteo.png',full_page=True)
    pg.click('nav >> text=Admin'); pg.wait_for_timeout(300); pg.click('nav >> text=Sorteo'); pg.wait_for_timeout(1200)
    pg.locator('.mrow .chip').first.click(); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/e_5_edit.png')
    pg.click('text=Cancelar'); pg.locator('text=Re-sortear partido').first.click if False else None
    print('canvas',pg.locator('canvas').count(),'errs',errs)
    b.close()
