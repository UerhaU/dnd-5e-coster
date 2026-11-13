from pathlib import Path
import json,zipfile,base64,html
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1];PRE=ROOT/'previews'
tokens=json.loads((ROOT/'tokens.json').read_text(encoding='utf-8'))
def luminance(h):
    values=[int(h[i:i+2],16)/255 for i in [1,3,5]]
    return sum((v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4)*w for v,w in zip(values,[.2126,.7152,.0722]))
def ratio(a,b):
    a,b=sorted([luminance(a),luminance(b)]);return round((b+.05)/(a+.05),2)
c=tokens['color'];pairs={'text/paper':('ink','paper'),'secondary/paper':('inkSecondary','paper'),'secondary/inset':('inkSecondary','paperInset'),'accent/paper':('cinnabar','paper'),'button':('onAccent','cinnabar'),'disabled/inset':('disabled','paperInset'),'blue/paper':('ultramarine','paper'),'warning/paper':('warning','paper'),'error/paper':('error','paper'),'success/paper':('success','paper')}
contrast={name:ratio(c[a],c[b]) for name,(a,b) in pairs.items()}
assert min(contrast.values())>=4.5,contrast
(ROOT/'contrast.json').write_text(json.dumps(contrast,indent=2),encoding='utf-8')
attr=json.loads((ROOT/'assets/icons/attribution.json').read_text(encoding='utf-8'));unique={v['source']:v for v in attr.values()}
credit='# Иконки / Game-icons.net\n\nАвторы: Lorc и Delapouite. Лицензия: [Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/).\n\nИзменения: удалён фон SVG; цвет приведён к currentColor для ультрамариновой печати.\n\n'
credit+=''.join(f'- [{v["title"]}]({v["source"]}) — {v["author"].title()}.\n' for v in unique.values())
(ROOT/'licenses/ICONS-ATTRIBUTION.md').write_text(credit,encoding='utf-8')
font=base64.b64encode((ROOT/'assets/fonts/ptsans-400.woff2').read_bytes()).decode()
cards=''
for name,title in [('01-menu','Главное меню'),('02-reference','Справочник'),('03-characters','Мои персонажи'),('04-creator','Конструктор'),('05-character-sheet','Лист и инвентарь'),('06-portrait-editor','Редактор портрета')]:
    cards+=f'<figure><figcaption>{title}</figcaption><img src="{name}-1920.png" alt="{title}"></figure>'
sheet='<!doctype html><html lang="ru"><meta charset="utf-8"><title>Костёр / Гравюра / Д1</title><style>@font-face{font-family:PT;src:url(data:font/woff2;base64,'+font+')}*{box-sizing:border-box}body{margin:0;background:#E9DBB9;color:#263751;font:16px PT,sans-serif;padding:25px}header{font-size:28px;border-bottom:3px double #A18C64;padding-bottom:15px;margin-bottom:20px;display:flex;justify-content:space-between}header span{font-size:13px;align-self:end}main{display:grid;grid-template-columns:1fr 1fr;gap:20px}figure{margin:0}figcaption{font-size:14px;margin-bottom:8px;color:#8C3528}img{display:block;width:100%;border:1px solid #A18C64}</style><header>КОСТЁР / ГРАВЮРА<span>Д1 · шесть ключевых экранов</span></header><main>'+cards+'</main></html>'
(PRE/'all-screens.html').write_text(sheet,encoding='utf-8')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',headless=True)
    page=b.new_page(viewport={'width':1920,'height':1080},device_scale_factor=1)
    page.goto((PRE/'all-screens.html').as_uri());page.evaluate('document.fonts.ready');page.screenshot(path=str(PRE/'all-screens.png'),full_page=True)
    # Read the lower components rather than checking only the first viewport.
    page.goto((ROOT/'components.html').as_uri()+'?present=1');page.evaluate('document.fonts.ready')
    for i,key in enumerate(['matrix','icons','portrait-spec','tokens','licenses']):
        page.locator('#'+key).scroll_into_view_if_needed();page.screenshot(path=str(PRE/f'components-{key}.png'))
    b.close()
archive=ROOT.parent/'koster-d1-gravura.zip'
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
    for f in ROOT.rglob('*'):
        if f.is_file() and '__pycache__' not in f.parts and f.name not in ['game-icons-master.zip','freeze_sources.py']:
            z.write(f,Path('koster-d1-gravura')/f.relative_to(ROOT))
print(json.dumps({'archive':str(archive),'size':archive.stat().st_size,'minContrast':min(contrast.values()),'iconMappings':len(attr),'iconSources':len(unique),'screens':6,'components':31,'states':217},ensure_ascii=False,indent=2))
