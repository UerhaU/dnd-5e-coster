from pathlib import Path
import urllib.request, zipfile, io, json, re
ROOT=Path(__file__).resolve().parents[1]
cache=ROOT/'source/game-icons-master.zip'
if not cache.exists():cache.write_bytes(urllib.request.urlopen('https://codeload.github.com/game-icons/icons/zip/refs/heads/master',timeout=90).read())
z=zipfile.ZipFile(cache)
names=z.namelist()
requests={
 'spells':['spell-book','book-aura'],'equipment':['broadsword'],'races':['elf-helmet','cowled'],'classes':['crossed-swords'],'backgrounds':['quill-ink'],'feats':['aura','sparkles'],'skills':['archery-target'],'languages':['conversation','talk'],'conditions':['bleeding-eye'],
 'strength':['biceps'],'dexterity':['sprint','wingfoot'],'constitution':['heart-organ','heart-beats'],'intelligence':['brain'],'wisdom':['owl'],'charisma':['shining-heart','heart-wings'],
 'fire':['fireball'],'cold':['snowflake-1','snowflake-2'],'lightning':['lightning-arc'],'poison':['poison-bottle'],'acid':['acid-blob'],'necrotic':['death-skull'],'radiant':['sun'],'psychic':['psychic-waves','brain'],'thunder':['sonic-boom'],'slashing':['sword-wound'],'piercing':['arrow-cluster'],'bludgeoning':['hammer-drop'],'force':['magic-swirl','aura'],
 'abjuration':['shield-reflect'],'conjuration':['pentagram-rose','pentagram'],'divination':['crystal-ball'],'enchantment':['hypnosis','enlightenment'],'evocation':['fireball'],'illusion':['fairy-wand'],'necromancy':['death-skull'],'transmutation':['feather'],
 'head':['visored-helm'],'cloak':['cloak'],'armor':['chest-armor','breastplate'],'gloves':['gauntlet'],'boots':['boots'],'amulet':['gem-necklace'],'ring':['ring'],'shield':['round-shield','bordered-shield'],'sword':['broadsword'],'bow':['bowman','bow-arrow'],'dagger':['plain-dagger','daggers'],'potion':['potion-ball'],'backpack':['knapsack'],'coins':['two-coins'],'dice':['perspective-dice-six-faces-random','rolling-dices'],'person':['cowled'],'book':['book-cover'],'scroll':['scroll-unfurled'],'rope':['rope-coil'],'torch':['torch'],'rations':['meat'],'water':['water-drop'],'flame':['campfire','flame'],'lock':['padlock'],'search':['magnifying-glass'],'map':['treasure-map'],'plus':['cross-mark'],'heart':['heart-plus'],'quill':['quill-ink'],'check':['check-mark'],'settings':['cog'],'exit':['exit-door']
}
requests.update({'necrotic':['skull-crossed-bones'],'necromancy':['skull-crossed-bones'],'cloak':['wing-cloak'],'water':['droplets'],'heart':['heart-organ'],'tools':['lockpicks']})
mapping={}
for key, candidates in requests.items():
    selected=None
    for base in candidates:
        for author in ['lorc','delapouite']:
            matches=[n for n in names if n.endswith(f'/{author}/{base}.svg')]
            if matches:selected=(matches[0],author,base);break
        if selected:break
    if not selected:
        print('MISSING',key,candidates,flush=True);continue
    path,author,base=selected
    original=z.read(path).decode()
    # Remove the default black square and inherit the UI ink color.
    svg=re.sub(r'<path d="M0 0h512v512H0z"\s*/>','',original)
    svg=svg.replace('fill="#fff"','fill="currentColor"').replace('<svg ','<svg class="gi" aria-hidden="true" ')
    (ROOT/'assets/icons'/f'{key}.svg').write_text(svg,encoding='utf-8')
    mapping[key]={'author':author,'title':base.replace('-',' ').title(),'source':f'https://game-icons.net/1x1/{author}/{base}.html','license':'https://creativecommons.org/licenses/by/3.0/','modified':'Удалён фон; цвет заменён на currentColor.'}
(ROOT/'assets/icons/attribution.json').write_text(json.dumps(mapping,ensure_ascii=False,indent=2),encoding='utf-8')
print('Icons:',len(mapping),'/',len(requests),flush=True)
