from pathlib import Path
import json
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1];PRE=ROOT/'previews'
files=['01-menu','02-reference','03-characters','04-creator','05-character-sheet','06-portrait-editor','components']
errors=[];checks=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',headless=True,args=['--allow-file-access-from-files'])
    page=b.new_page(viewport={'width':1920,'height':1080},device_scale_factor=1)
    page.on('pageerror',lambda e:errors.append(str(e)))
    for size in [(1920,1080),(1366,768)]:
        page.set_viewport_size({'width':size[0],'height':size[1]})
        for name in files:
            page.goto((ROOT/(name+'.html')).as_uri()+'?present=1');page.evaluate('document.fonts.ready');page.wait_for_timeout(100)
            page.screenshot(path=str(PRE/f'{name}-{size[0]}.png'))
            data=page.evaluate('''()=>({width:innerWidth,scroll:document.body.scrollWidth,height:innerHeight,bodyHeight:document.body.scrollHeight,spills:[...document.querySelectorAll('.screen button,.screen h1,.screen h2,.screen strong,.screen .matrix-head')].filter(e=>e.offsetParent!==null&&e.clientWidth>0&&e.scrollWidth>e.clientWidth+4).map(e=>({text:e.textContent.trim().slice(0,80),width:e.clientWidth,scroll:e.scrollWidth}))})''')
            checks.append({'file':name,'size':size,'layout':data})
    page.set_viewport_size({'width':1366,'height':768})
    # Every requested screen state, including recovery.
    for name in files[:6]:
        page.goto((ROOT/(name+'.html')).as_uri())
        for state in ['empty','loading','error','partial','normal']:
            page.select_option('#state',state)
            assert page.locator('#state-overlay').is_visible()==(state in ['empty','loading','error'])
            assert page.locator('#state-banner').is_visible()==(state=='partial')
    # Character library operations.
    page.goto((ROOT/'03-characters.html').as_uri())
    page.locator('[data-char-filter="draft"]').click();assert page.locator('.character-record').count()==1
    page.locator('[data-char-filter="all"]').click();page.locator('[data-char-action="copy"]').first.click();assert page.locator('.character-record').count()==4
    page.locator('[data-char-action="delete"]').last.click();assert page.locator('dialog').is_visible();page.locator('#modal-actions button').last.click();assert page.locator('.character-record').count()==3
    page.locator('[data-char-action="rename"]').first.click();page.locator('#rename-input').fill('Рэль Тестовый');page.locator('#modal-actions button').last.click();assert page.locator('.character-record h2').first.inner_text()=='Рэль Тестовый'
    with page.expect_download() as dl:page.locator('[data-char-action="export"]').first.click()
    assert dl.value.suggested_filename.endswith('.json')
    # Constructor: allocation, prerequisites, class confirmation, keyboard tooltip, review links.
    page.goto((ROOT/'04-creator.html').as_uri());page.locator('[data-step="6"]').click();assert page.locator('#point-counter').inner_text()=='Осталось 0 из 27 очков';page.locator('[data-apply-points]').click();assert page.locator('#attributes strong').first.inner_text()=='16'
    page.select_option('[data-ability="0"]','8');assert 'Осталось 9' in page.locator('#point-counter').inner_text();page.select_option('[data-ability="0"]','15');page.locator('[data-apply-points]').click()
    page.locator('[data-step="4"]').click();page.locator('[data-background="Солдат"]').check();page.locator('[data-step="7"]').click();assert page.locator('[data-skill="Атлетика"]').is_disabled();page.locator('[data-skill="Восприятие"]').check();page.locator('[data-skill="Акробатика"]').check();assert '2 из 2' in page.locator('#skill-counter').inner_text()
    page.locator('[data-step="2"]').click();page.locator('[data-class="1"]').click();assert page.locator('dialog').is_visible();page.locator('#modal-actions button').last.click();assert page.locator('#summary-class').inner_text()=='Волшебник'
    page.locator('#class-level').fill('5');page.locator('#class-level').press('Tab');assert page.locator('#proficiency strong').inner_text()=='+3'
    page.locator('#proficiency').focus();page.keyboard.press('t');assert page.locator('#tooltip-backdrop').is_visible();page.keyboard.press('Escape');assert not page.locator('#tooltip').is_visible()
    page.locator('[data-action="save"]').click();page.reload();assert page.locator('#summary-class').inner_text()=='Волшебник'
    # Capture all form steps on a fresh baseline.
    page.evaluate('localStorage.clear()');page.goto((ROOT/'04-creator.html').as_uri()+'?present=1')
    page.evaluate("creator.background='Солдат';creator.done[4]=true")
    for step in [0,1,3,4,5,6,7,8,9,10,11,12]:
        page.evaluate(f'setStep({step})');page.screenshot(path=str(PRE/f'creator-step-{step+1:02d}-1366.png'))
    # Reference filters and cross-category search.
    page.goto((ROOT/'02-reference.html').as_uri());page.locator('#spell-search').fill('fireball');assert page.locator('.spell-row').count()==1
    page.locator('#spell-search').fill('');page.select_option('#filter-level','9');assert page.locator('#search-empty').is_visible();page.select_option('#filter-level','all');page.locator('#spell-search').fill('меч');page.locator('[data-global-result="sword"]').click();assert 'Длинный меч' in page.locator('.spell-card').inner_text()
    # Sheet: an actual two-handed transaction, HP validation, resource restoration.
    page.goto((ROOT/'05-character-sheet.html').as_uri());page.locator('#two-hand').click();assert page.locator('dialog').is_visible();page.locator('#modal-actions button').last.click();assert page.locator('#sheet-ac').inner_text()=='16';assert page.locator('#sword-damage').inner_text()=='1к10 + 3';page.locator('#two-hand').uncheck();assert page.locator('#sheet-ac').inner_text()=='18'
    page.locator('[data-action="change-hp"]').click();page.locator('#hp-input').fill('20');page.locator('#modal-actions button').last.click();assert page.locator('#hp-value').inner_text()=='20'
    page.locator('[data-sheet-tab="features"]').click();page.locator('[data-resource="wind"]').click();assert '0 / 1' in page.locator('[data-resource="wind"]').inner_text();page.locator('[data-action="short-rest"]').click();page.locator('#modal-actions button').last.click();assert '1 / 1' in page.locator('[data-resource="wind"]').inner_text();assert page.locator('#hp-value').inner_text()=='20'
    page.locator('[data-sheet-tab="equipment"]').click();page.locator('[data-item-filter="magic"]').click();assert page.locator('.inventory-cell[data-item]').count()==1
    page.locator('[data-item="potion"]').first.focus();assert page.locator('#tooltip').is_visible();assert '2к4 + 2' in page.locator('#tooltip').inner_text()
    # Components: 31 components × seven states; both popover and modal paths.
    page.goto((ROOT/'components.html').as_uri());assert page.locator('.component-cell').count()==217
    page.locator('[data-demo="modal"]').first.click();assert page.locator('dialog').is_visible();page.keyboard.press('Escape');assert not page.locator('dialog').is_visible()
    page.goto((ROOT/'index.html').as_uri());page.evaluate('document.fonts.ready');page.screenshot(path=str(PRE/'00-overview.png'),full_page=True)
    b.close()
(ROOT/'verification.json').write_text(json.dumps({'runtimeErrors':errors,'checks':checks,'componentStates':217,'interactions':'passed'},ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'runtimeErrors':errors,'views':len(checks),'componentStates':217,'spills':[c for c in checks if c['layout']['spills']]},ensure_ascii=False,indent=2))
assert not errors,errors
assert all(c['layout']['width']>=c['layout']['scroll'] for c in checks)
