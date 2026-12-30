-- Костёр • 5e (2014). Данные хранятся только в состоянии этого предмета.
local S, previous, shown
local function copy(t)
    if type(t) ~= "table" then return t end
    local out = {}
    for k,v in pairs(t) do out[k] = copy(v) end
    return out
end

local function model(u)
    return u.guid and getObjectFromGUID(u.guid)
end

local function distance(u,v)
    local a,b = model(u),model(v)
    if not a or not b then return nil end
    local p,q = a.getPosition(), b.getPosition()
    local x,z = S.cell or Grid.sizeX, S.cell or Grid.sizeY
    if not x or not z or x <= 0 or z <= 0 then return nil end
    -- Квадратная сетка, одна диагональ за одну клетку. Координаты центров.
    return 5 * math.floor(0.5 + math.max(math.abs(p.x-q.x)/x,math.abs(p.z-q.z)/z))
end

local function actor()
    return S.units[S.order[S.turn]]
end
local function move()
    return actor().actions[S.action]
end
local function chooseTarget()
    local u,a = actor(),move()
    if a.kind == "heal" then S.target = S.order[S.turn]; return end
    for i,v in ipairs(S.units) do
        if (not not v.enemy) ~= (not not u.enemy) and v.hp > 0 then S.target=i; return end
    end
    S.target = S.order[S.turn]
end

local function pools(u,a)
    local list = {}
    if not a.level or a.free then return list end
    for i,n in ipairs(u.slots or {}) do
        if i >= a.level and n > 0 then table.insert(list, {level=i, left=n}) end
    end
    if u.pact and u.pact.level >= a.level and u.pact.count > 0 then
        table.insert(list, {level=u.pact.level,left=u.pact.count,pact=true})
    end
    return list
end

local function pick(i)
    S.action,S.pool = i,1
    if move().kind == "heal" or S.target == S.order[S.turn] then chooseTarget() end
end
local function beginTurn()
    S.used,S.bonus,S.strikes,S.mode,S.cover = false,false,0,0,0
    S.action,S.pool = 1,1
    chooseTarget()
end

local function startFight()
    for _,u in ipairs(S.units) do
        if u.hp<=0 then return "Для нового боя выберите «Начать заново» в меню жетона" end
    end
    S.order,S.turn,S.round = {},1,1
    for i,u in ipairs(S.units) do
        if not model(u) then S.order=nil; return "Сначала привяжите все фигурки" end
        u.roll = math.random(1,20) + u.initiative
        table.insert(S.order,i)
    end
    table.sort(S.order,function(a,b)
        if S.units[a].roll == S.units[b].roll then return a < b end
        return S.units[a].roll > S.units[b].roll
    end)
    beginTurn()
end

local function advance()
    repeat
        S.turn = S.turn % #S.order + 1
        if S.turn == 1 then S.round=S.round+1 end
    until actor().hp > 0
    beginTurn()
end

local function has(list,value)
    for _,v in ipairs(list or {}) do if v==value then return true end end
    return false
end

local function hit(roll,bonus,ac)
    return roll == 20 or (roll ~= 1 and roll + bonus >= ac)
end
local function odds(bonus,ac,mode)
    local hits=0
    for i=1,20 do if hit(i,bonus,ac) then hits=hits+1 end end
    local p=hits/20
    if mode==1 then p=1-(1-p)^2 elseif mode==-1 then p=p*p end
    return math.floor(p*10000+0.5)/100
end
local function finished()
    local team,foe=false,false
    for _,u in ipairs(S.units) do
        if u.hp > 0 then
            if u.enemy then foe=true else team=true end
        end
    end
    if not team then return "Группа выбыла" elseif not foe then return "Противники выбыли" end
end

local function preview()
    local u,v,a=actor(),S.units[S.target],move()
    local d=distance(u,v)
    local pool=pools(u,a)[S.pool]
    local info={d=d,mode=S.mode,pool=pool,level=pool and pool.level or a.level}
    if finished() then info.error=finished()
    elseif u.hp<=0 then info.error="Передайте ход"
    elseif a.offhand and (S.strikes==0 or S.bonus) then info.error="Нужна атака основной рукой и свободное бонусное действие"
    elseif not a.offhand and (S.used or (S.strikes>0 and (a.level or S.strikes>=u.attacks))) then info.error="Действие потрачено"
    elseif a.once and a.spent then info.error="Уже использовано"
    elseif a.level and not a.free and not pool then info.error="Нет подходящих ячеек"
    elseif a.ammo and (u.ammo[a.ammo] or 0)<=0 then info.error="Кончились боеприпасы"
    elseif a.kind=="manual" then info.note="Вручную · эффект и время накладывания проверьте по книге"
    elseif not d then info.error="Не вижу фигурку или сетку"
    elseif a.kind~="heal" and (u==v or v.hp<=0) then info.error="Выберите другую цель"
    elseif d>math.max(a.range,a.long or 0) then info.error="Вне дальности"
    elseif a.kind=="save" then
        -- Вероятность провала спасброска. Естественные 1 и 20 здесь обычные числа.
        info.percent=math.max(0,math.min(20,a.dc-v[a.save]-1))*5
        info.note="Шанс провала спасброска цели"
    elseif a.kind=="attack" then
        local penalty = d>a.range
        if a.icon=="bow" or (a.level and a.range>5) then
            for _,other in ipairs(S.units) do
                if (not not u.enemy)~=(not not other.enemy) and other.hp>0
                  and (distance(u,other) or 999)<=5 then penalty=true; break end
            end
        end
        if penalty then
            info.mode=S.mode==1 and 0 or -1
            info.note=d>a.range and "Дальняя дистанция" or "Враг рядом"
        end
        info.ac=v.ac+S.cover
        info.percent=odds(a.hit,info.ac,info.mode)
    end
    return info
end

local function damage(v,amount,kind)
    if has(v.immune,kind) then return 0 end
    if has(v.resist,kind) then amount=math.floor(amount/2) end
    if has(v.weak,kind) then amount=amount*2 end
    return math.max(0,amount)
end

local function resolve(info)
    local u,v,a=actor(),S.units[S.target],move()
    if info.pool then
        if info.pool.pact then u.pact.count=u.pact.count-1
        else u.slots[info.level]=u.slots[info.level]-1 end
    end
    if a.once then a.spent=true end
    if a.ammo then u.ammo[a.ammo]=u.ammo[a.ammo]-1 end
    local log=u.name.." · "..a.name
    if a.kind=="manual" then return log.." · отмечено вручную, эффект не рассчитан" end
    if a.offhand then S.bonus=true
    elseif a.level then S.used=true
    else S.strikes=S.strikes+1 end
    log=log.." → "..v.name
    local count=a.count
    if a.upcast then count=count+info.level-a.level end
    if a.kind=="save" then
        local roll=math.random(1,20)
        local total=roll+v[a.save]
        log=log.." · спасбросок "..roll.." ("..total.." против Сл "..a.dc..")"
        if total>=a.dc then return log.." · без урона" end
    elseif a.kind=="attack" then
        local roll=math.random(1,20)
        local dice=tostring(roll)
        if info.mode~=0 then
            local second=math.random(1,20)
            dice=dice.."/"..second
            roll=info.mode==1 and math.max(roll,second) or math.min(roll,second)
        end
        log=log.." · к20: "..dice.." ("..(roll+a.hit).." против КД "..info.ac..")"
        if not hit(roll,a.hit,info.ac) then return log.." · промах" end
        if roll==20 then count=count*2; log=log.." · крит!" end
    end
    local amount=a.bonus
    for i=1,count do amount=amount+math.random(1,a.sides) end
    if a.kind=="heal" then
        local healed=math.min(math.max(amount,0),v.max-v.hp)
        v.hp=v.hp+healed
        return log.." · восстановлено "..healed.." ОЗ"
    end
    amount=damage(v,amount,a.type)
    if a.kind=="missile" then amount=amount*(2+info.level) end
    v.hp=math.max(0,v.hp-amount)
    return log.." · урон "..amount.." · осталось "..v.hp.." ОЗ"
end
