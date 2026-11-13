from pathlib import Path
import json
ROOT=Path(__file__).resolve().parents[1]
tokens={
 'color':{'background':'#CBB98F','paper':'#E9DBB9','paperRaised':'#F0E3C3','paperInset':'#DACEA8','ink':'#263751','inkSecondary':'#4F544E','ultramarine':'#2F4D81','cinnabar':'#8C3528','olive':'#565C32','success':'#365942','error':'#96362C','warning':'#6D4F1C','disabled':'#555246','border':'#A18C64','borderStrong':'#726344','focus':'#2F4D81','onAccent':'#FFF1CC','scrim':'#1C253AC0','portraitBorder':'#263751','portraitBorderAlt':'#8C3528'},
 'font':{'heading':{'family':'PT Serif','fallback':'Georgia, serif','weight':700},'body':{'family':'PT Sans','fallback':'Arial, sans-serif','weight':400},'numbers':{'family':'PT Sans','feature':'tabular-nums','weight':700},'size':{'micro':11,'caption':12,'body':14,'bodyLarge':16,'h3':20,'h2':26,'h1':34,'display':88},'lineHeight':{'compact':1.25,'body':1.6,'reading':1.75}},
 'space':[0,4,8,12,16,20,24,32,40,48],
 'layout':{'minimumWidth':1366,'minimumHeight':768,'primaryWidth':1920,'primaryHeight':1080,'columns':12,'gutter':20,'outerMargin':20,'titlebar':30,'toolbar':44,'footer':48,'stepsWidth':158,'summaryWidth':246,'controlHeight':30,'compactRowHeight':34,'inventoryCell':64},
 'radius':{'panel':0,'control':0,'tag':0,'portrait':0},
 'border':{'hairline':'1px solid #A18C64','strong':'1px solid #726344','frame':'3px double #A18C64','focus':'3px solid #2F4D81'},
 'shadow':{'inset':'inset 0 0 0 1px #FFFFFF30','raised':'1px 2px 0 #72634440','popover':'0 8px 24px #26375140','modal':'0 16px 60px #19243B66'},
 'motion':{'hover':100,'press':70,'tooltip':120,'modal':160,'reduced':0},
 'portrait':{'canvas':128,'insideBorder':5,'characterArea':118,'nearestNeighbor':True}
}
(ROOT/'tokens.json').write_text(json.dumps(tokens,ensure_ascii=False,indent=2),encoding='utf-8')
css='/* Костёр / Гравюра / дизайн-токены. Все размеры в px, длительности в ms. */\n:root{\n'
for k,v in tokens['color'].items():
    key=''.join('-'+c.lower() if c.isupper() else c for c in k);css+=f'  --color-{key}: {v};\n'
for k,v in tokens['font']['size'].items():css+=f'  --font-size-{k}: {v}px;\n'
for i,v in enumerate(tokens['space']):css+=f'  --space-{i}: {v}px;\n'
for k,v in tokens['layout'].items():
    key=''.join('-'+c.lower() if c.isupper() else c for c in k);css+=f'  --layout-{key}: {v}'+('' if k=='columns' else 'px')+';\n'
for group in ['radius','border','shadow','motion']:
    for k,v in tokens[group].items():css+=f'  --{group}-{k}: {v}'+('ms' if group=='motion' else 'px' if group=='radius' else '')+';\n'
css+='  --font-heading: "PT Serif", Georgia, serif;\n  --font-body: "PT Sans", Arial, sans-serif;\n  --font-numbers: "PT Sans", Arial, sans-serif;\n  --font-heading-weight:700;\n  --font-body-weight:400;\n  --font-number-weight:700;\n  --line-height-compact:1.25;\n  --line-height-body:1.6;\n  --line-height-reading:1.75;\n  --number-feature:tabular-nums;\n  --portrait-canvas:128px;\n  --portrait-border:5px;\n  --portrait-art:118px;\n}\n@media(prefers-reduced-motion:reduce){:root{--motion-hover:0ms;--motion-press:0ms;--motion-tooltip:0ms;--motion-modal:0ms;}}\n'
(ROOT/'tokens.css').write_text(css,encoding='utf-8')
print('tokens.css / tokens.json')
