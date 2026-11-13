from pathlib import Path
import re,json
ROOT=Path(__file__).resolve().parents[1];SRC=ROOT/'source';V2=ROOT.parent/'koster-d1-v2'
page=(V2/'02-engraving.html').read_text(encoding='utf-8')
for key,selector in [('menu','menu-screen'),('spell','spell-screen'),('class','creator-screen')]:
    m=re.search(r'<section class="screen '+selector+r'".*?</section>',page,re.S)
    assert m,key
    (SRC/(key+'.html')).write_text(re.sub(r' hidden(?=>)','',m.group(0),count=1),encoding='utf-8')
for old,new in [('base.css','base.css'),('desktop.css','desktop.css'),('tune.css','direction.css')]:
    (SRC/new).write_text((V2/'source'/old).read_text(encoding='utf-8'),encoding='utf-8')
(SRC/'theme.json').write_text(json.dumps(json.loads((V2/'source/themes.json').read_text(encoding='utf-8'))[1],ensure_ascii=False,indent=2),encoding='utf-8')
original=json.loads((V2/'assets/prompts.json').read_text(encoding='utf-8'))
classes=json.loads((V2/'assets/class-prompts.json').read_text(encoding='utf-8'))
prompts={'mode':'built-in image_gen, previously approved light direction; no new images generated for other directions','assets':[
 {'file':'engraving.webp','prompt':next(p['prompt'] for p in original['prompts'] if p['key']=='engraving')},
 {'file':'fighter-engraving.webp','prompt':next(p['prompt'] for p in classes['prompts'] if p['key']=='fighter-engraving')},
 {'file':'fireball-engraving.webp','prompt':classes['engravedSpell']}
]}
(ROOT/'assets/prompts.json').write_text(json.dumps(prompts,ensure_ascii=False,indent=2),encoding='utf-8')
print('Local sources frozen.')
