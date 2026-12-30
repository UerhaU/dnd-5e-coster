-- Однократная установка панели. При ходе меняем только собственные поля.
local prefix, ui, ready
local gold,ivory,muted = "#F5C47F","#F3E6CF","#B5C9CD"
local function style(selected)
    return (selected and "#784D28" or "#263640").."|#916637|#533617|#24282C"
end
local function assets()
    local list={}
    for _,a in ipairs(ui.getCustomAssets() or {}) do
        if string.sub(a.name,1,#prefix)~=prefix then table.insert(list,a) end
    end
    return list
end
local function others()
    local list={}
    for _,n in ipairs(ui.getXmlTable() or {}) do
        local id=(n.attributes or {}).id or ""
        if string.sub(id,1,#prefix)~=prefix then table.insert(list,n) end
    end
    return list
end

local function layout()
    local roots=others()
    local function box(id,w,h,y)
        local children={}
        table.insert(roots,{tag="Panel",attributes={id=prefix..id,width=w,height=h,
            rectAlignment="LowerCenter",offsetXY="0 "..y,color="#0B141BF7",active="false"},children=children})
        return function(tag,name,x,top,width,height,size,accent)
            local attr={id=prefix..name,rectAlignment="UpperLeft",offsetXY=x.." "..(-top),
                width=width,height=height}
            if tag=="Button" then
                attr.onClick=self.getGUID().."/kosterClick"
                attr.colors=style(accent)
                attr.textColor=ivory
                attr.textAlignment="MiddleCenter"
            elseif tag=="Text" then
                attr.color=accent or ivory
                attr.alignment="MiddleCenter"
                attr.raycastTarget="false"
            elseif tag=="Panel" then attr.color=accent
            end
            if size then
                attr.fontSize=size
                attr.resizeTextForBestFit="true"
                attr.resizeTextMinSize="10"
                attr.resizeTextMaxSize=size
            end
            table.insert(children,{tag=tag,attributes=attr})
        end
    end
    local mini=box("mini",166,38,10)
    mini("Button","open",0,0,166,38,18,true)
    local prep=box("prep",800,169,12)
    prep("Panel","edge",0,0,800,2,nil,"#C49C5E")
    prep("Text","title",12,8,776,30,22,gold)
    prep("Text","help",12,41,776,25,17,muted)
    prep("Button","prev",16,75,38,38,21)
    prep("Text","who",58,75,249,38,18)
    prep("Button","next",310,75,38,38,21)
    prep("Button","bind",356,75,203,38,17,true)
    prep("Button","owner",567,75,217,38,17)
    prep("Button","cell",16,121,209,35,16)
    prep("Button","hidePrep",233,121,115,35,16)
    prep("Text","bound",354,121,203,35,16,muted)
    prep("Button","start",567,121,217,35,17,true)

    local bar=box("bar",928,230,12)
    bar("Panel","line",0,0,928,2,nil,"#CC9F5C")
    bar("Text","round",10,8,125,24,17,gold)
    bar("Text","order",143,8,726,24,16)
    bar("Button","hide",878,6,40,26,17)
    bar("Panel","divider",10,38,908,1,nil,"#6B553D")
    bar("Text","active",10,46,200,30,21,gold)
    bar("Panel","track",20,83,180,6,nil,"#462523")
    bar("Panel","life",20,83,180,6,nil,"#C74B42")
    bar("Text","stats",10,96,200,23,16)
    bar("Text","resources",10,123,200,45,16,muted)
    bar("Button","undo",14,179,93,37,16)
    bar("Button","end",113,179,93,37,16)
    bar("Button","left",217,50,29,53,21)
    for i=1,4 do bar("Button","act"..i,251+(i-1)*114,50,109,53,15) end
    bar("Button","right",707,50,29,53,21)
    bar("Text","details",217,108,519,27,17,muted)
    bar("Button","target",217,140,196,30,15)
    bar("Button","mode",419,140,154,30,15)
    bar("Button","cover",579,140,157,30,15)
    bar("Text","log",217,175,519,45,15,gold)
    bar("Text","chance",744,43,174,42,29,gold)
    bar("Text","distance",744,85,174,25,16)
    bar("Button","slot",748,115,166,30,15)
    bar("Button","go",748,151,166,31,17,true)
    bar("Button","pass",748,187,166,31,16)
    return roots
end
local function attr(id,t)
    ui.setAttributes(prefix..id,t)
end
local function text(id,value)
    attr(id,{text=tostring(value)})
end
local function show(id,visible)
    attr(id,{active=tostring(not not visible)})
end
local function enabled(id,ok)
    attr(id,{interactable=tostring(not not ok)})
end
local function owner(u)
    return u.owner or "Ведущий"
end
local function stats(u)
    return u.hp.."/"..u.max.." ОЗ   ·   КД "..u.ac
end
local function poolText(u)
    local list={}
    for i,n in ipairs(u.slots or {}) do
        if n>0 then table.insert(list,i.." ур. ×"..n) end
    end
    if u.pact then table.insert(list,"Договор "..u.pact.level.." ×"..u.pact.count) end
    return table.concat(list,"   ")
end
local function update()
    if not ready then return end
    show("mini",S.hide)
    show("bar",not S.hide and S.order)
    show("prep",not S.hide and not S.order)
    text("open","К О С Т Ё Р")
    if S.hide then return end
    if not S.order then
        local u=S.units[S.index]
        local n=0
        for _,unit in ipairs(S.units) do if model(unit) then n=n+1 end end
        text("title","К О С Т Ё Р    /    Расстановка")
        text("help","Ведущий, выделите одну фигурку на столе и нажмите «Связать». Повторите для всех участников.")
        text("prev","‹"); text("next","›")
        text("who",S.index..".  "..u.name..(model(u) and "  •" or ""))
        text("bind",model(u) and "Заменить фигурку" or "Связать")
        text("owner","Управляет: "..owner(u))
        enabled("owner",not u.enemy)
        text("cell",S.cell and "5 футов = "..S.cell.." ед." or "5 футов = клетка стола")
        text("hidePrep","Свернуть")
        text("bound","На столе  "..n.." / "..#S.units)
        text("start","Бросить инициативу")
        enabled("start",n==#S.units)
        return
    end
    local u,v,a=actor(),S.units[S.target],move()
    shown=preview()
    local order={}
    for j=0,#S.order-1 do
        local unit=S.units[S.order[(S.turn-1+j)%#S.order+1]]
        table.insert(order,unit.name.." "..unit.roll..(unit.hp==0 and " ×" or ""))
    end
    text("round","Раунд "..S.round)
    text("order",table.concat(order,"   ›   "))
    text("hide","—")
    text("active",u.name.."  ·  "..owner(u))
    attr("life",{width=tostring(math.max(1,math.floor(180*u.hp/u.max)))})
    text("stats",stats(u))
    local remaining=u.used and 0 or u.attacks-S.strikes
    text("resources","Атак: "..remaining.."   ·   Бонус: "..(S.bonus and "0" or "1").."\n"..poolText(u))
    text("end","К расстановке")
    text("undo","Отменить"); enabled("undo",previous~=nil)
    text("left","‹"); text("right","›")
    enabled("left",#u.actions>4); enabled("right",#u.actions>4)
    for j=1,4 do
        local i=math.floor((S.action-1)/4)*4+j
        local entry=u.actions[i]
        show("act"..j,entry~=nil)
        if entry then
            local props={text=entry.name,colors=style(i==S.action)}
            if S.images then props.icon=prefix..entry.icon; props.iconWidth="26" end
            attr("act"..j,props)
        end
    end
    local info=shown
    local count=a.count+(a.upcast and info.level-a.level or 0)
    local desc=count>0 and count.."к"..a.sides or ""
    if a.bonus~=0 or count==0 then desc=desc..(a.bonus>0 and count>0 and "+" or "")..a.bonus end
    if a.kind=="missile" then desc=(2+info.level).." × ("..desc..") · одна цель" end
    if a.kind=="heal" then desc=desc.." лечения" end
    if a.ammo then desc=desc.."   ·   "..a.ammo.." ×"..u.ammo[a.ammo] end
    if a.kind=="manual" then desc="Эффект вручную" else desc=desc.."   ·   "..a.range.." фт" end
    text("details",a.name.."   ·   "..desc)
    text("target",v.name.."  ·  "..v.hp.." ОЗ   ›")
    text("mode",S.mode==0 and "Обычно" or S.mode==1 and "Преимущество" or "Помеха")
    text("cover",S.cover==0 and "Без укрытия" or "Укрытие +"..S.cover)
    enabled("mode",a.kind=="attack"); enabled("cover",a.kind=="attack")
    local chance=info.percent and (tostring(info.percent):gsub("%.0$",""):gsub("%.",",")).."%" or (a.kind=="manual" and "Вручную" or "Без броска")
    text("chance",info.error and "—" or chance)
    local defense=a.save and ((a.save=="dex" and "Лов" or "Тел").." · Сл "..a.dc) or "КД "..(info.ac or v.ac)
    text("distance",(info.d and info.d.." фт" or "Нет связи").."  ·  "..defense)
    local pool=info.pool
    text("slot",pool and ((pool.pact and "Договор " or "Ячейка ")..pool.level.." ×"..pool.left.."  ›")
        or (a.once and "Раз за отдых" or a.free and (a.level==0 and "Заговор" or "По желанию")
        or a.level and "Нет ячеек" or a.offhand and "Бонусное" or "Оружие"))
    enabled("slot",#pools(u,a)>1)
    text("go",a.kind=="manual" and "Отметить" or a.kind=="attack" and "Атаковать" or "Применить")
    enabled("go",not info.error)
    text("pass",finished() and "Завершить бой" or "Конец хода")
    local note=info.error or info.note or ""
    if not info.error and a.kind=="attack" and info.mode~=0 then
        note=note..(info.mode==1 and " · преимущество" or " · помеха")
    end
    text("log",(S.log or "Выберите цель и действие").."\n"..note)
end
