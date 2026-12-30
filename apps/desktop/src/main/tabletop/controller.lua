local function install()
    ready=false
    local nodes=layout()
    if S.images then
        local list=assets()
        for _,name in ipairs({"bow","sword","fire","force","heart","spells","necrotic"}) do
            table.insert(list,{name=prefix..name,url=iconBase..name..".png"})
        end
        ui.setXmlTable(nodes,list)
    else
        ui.setXmlTable(nodes)
    end
    Wait.frames(function()
        Wait.condition(function() ready=true; update() end,function() return not ui.loading end,
            12,function() ready=true; update() end)
    end,3)
end

function onLoad(saved)
    ui=UI
    prefix="koster_"..self.getGUID().."_"
    S=JSON.decode(saved)
    if not S or S.version~=1 then return end
    previous=nil
    S.initial=S.initial or copy(S.units)
    S.index=S.index or 1
    self.addContextMenuItem("Костёр · начать заново",function(color)
        if not Player[color].host then return end
        Player[color].showConfirmDialog("Сбросить бой, вернуть начальные ОЗ и ресурсы?",function()
            local units=copy(S.initial)
            for i,v in ipairs(units) do v.owner,v.guid=S.units[i].owner,S.units[i].guid end
            S={version=1,units=units,initial=S.initial,index=1,images=S.images,cell=S.cell}
            previous=nil
            update()
        end)
    end)
    self.addContextMenuItem("Костёр · изменить ОЗ цели",function(color)
        local p=Player[color]
        if not p.host or not S.order then return end
        local v=S.units[S.target]
        p.showInputDialog(v.name.." · "..v.hp.."/"..v.max.." ОЗ. Урон −5 или лечение +5","",function(value)
            if not S.order or S.units[S.target]~=v then return end
            local delta=tonumber((value:gsub("−","-")))
            if not delta or delta%1~=0 or math.abs(delta)>9999 then return end
            previous=copy(S)
            v.hp=math.max(0,math.min(v.hp+delta,v.max))
            S.log="Ведущий · "..v.name.." · "..v.hp.."/"..v.max.." ОЗ"
            broadcastToAll(S.log)
            update()
        end)
    end)
    self.addContextMenuItem("Костёр · вернуть панель",function(color)
        if Player[color].host then S.hide=false; install() end
    end)
    Wait.frames(install,45)
end
function onSave()
    if S then return JSON.encode(S) end
    return ""
end
function onDestroy()
    if not prefix then return end
    ready=false
    if S and S.images then ui.setXmlTable(others(),assets()) else ui.setXmlTable(others()) end
end
function onObjectDrop(_,o)
    if ready then
        for _,u in ipairs(S.units) do
            if u.guid==o.getGUID() then Wait.frames(update,5); return end
        end
    end
end
local function warn(p,msg)
    broadcastToColor(msg,p.color,{1,0.73,0.39})
end
local function focus(u)
    local obj=model(u)
    if obj then obj.highlightOn({1,0.7,0.24},1.6) end
end
local function setup(p,key)
    local u=S.units[S.index]
    if key=="bind" then
        local selected=p.getSelectedObjects()
        if #selected~=1 or selected[1].getGUID()==self.getGUID() then
            return warn(p,"Выделите только одну фигурку на столе")
        end
        local guid=selected[1].getGUID()
        for i,v in ipairs(S.units) do
            if v.guid==guid and i~=S.index then return warn(p,"Уже занята: "..v.name) end
        end
        u.guid=guid
        focus(u)
        for j=1,#S.units do
            local i=(S.index+j-1)%#S.units+1
            if not model(S.units[i]) then S.index=i; break end
        end
    elseif key=="owner" and not u.enemy then
        local seats={}
        for _,seat in ipairs(Player.getPlayers()) do
            if not seat.host and seat.color~="Grey" then table.insert(seats,seat.color) end
        end
        table.sort(seats)
        local pos=0
        for i,c in ipairs(seats) do if c==u.owner then pos=i end end
        u.owner=seats[pos+1]
        if #seats==0 then warn(p,"За столом пока нет других игроков") end
    elseif key=="prev" or key=="next" then
        S.index=(S.index-1+(key=="next" and 1 or -1))%#S.units+1
        focus(S.units[S.index])
    elseif key=="cell" then
        local sizes={1,1.5,2,2.5,3}
        local pos=0
        for i,c in ipairs(sizes) do if c==S.cell then pos=i end end
        S.cell=sizes[pos+1]
    elseif key=="start" then
        local err=startFight()
        if err then return warn(p,err) end
        S.log="Инициатива брошена. Ходит "..actor().name
        broadcastToAll(S.log)
        focus(actor())
    end
end
local function play(p,key)
    local u=actor()
    local j=tonumber(string.match(key,"^act(%d)$"))
    if j then
        local i=math.floor((S.action-1)/4)*4+j
        if u.actions[i] then pick(i) end
    elseif key=="right" or key=="left" then
        local page=math.floor((S.action-1)/4)
        pick(((page+(key=="right" and 1 or -1))%math.ceil(#u.actions/4))*4+1)
    elseif key=="target" then
        S.target=S.target%#S.units+1
        focus(S.units[S.target])
    elseif key=="slot" then
        S.pool=S.pool%math.max(1,#pools(u,move()))+1
    elseif key=="mode" then
        S.mode=S.mode==0 and 1 or S.mode==1 and -1 or 0
    elseif key=="cover" then
        S.cover=S.cover==0 and 2 or S.cover==2 and 5 or 0
    elseif key=="go" then
        local info=preview()
        if info.error then return warn(p,info.error) end
        if not shown or shown.d~=info.d or shown.mode~=info.mode then
            return warn(p,"Положение изменилось. Проверьте шанс и подтвердите ещё раз.")
        end
        previous=copy(S)
        S.log=resolve(info)
        S.pool=1
        broadcastToAll(S.log)
        focus(S.units[S.target])
    elseif key=="pass" and not finished() then
        previous=copy(S)
        advance()
        focus(actor())
    end
end

function kosterClick(p,button,id)
    if not ready or string.sub(id,1,#prefix)~=prefix then return end
    local key=string.sub(id,#prefix+1)
    if key=="pass" and S.order and finished() then key="end" end
    if key=="hide" or key=="hidePrep" or key=="open" then
        if not p.host then return warn(p,"Панель общая. Свернуть её может ведущий.") end
        S.hide=key~="open"
    elseif not S.order then
        if not p.host then return warn(p,"Расстановкой управляет ведущий") end
        setup(p,key)
    elseif key=="undo" or key=="end" then
        if not p.host then return warn(p,"Это действие доступно ведущему") end
        if key=="undo" and previous then
            S,previous=previous,nil
            broadcastToAll("Ведущий отменил последний шаг")
        elseif key=="end" then
            S.order,S.log,previous=nil,nil,nil
        end
    elseif p.host or actor().owner==p.color then
        if key=="target" and button=="-2" then
            local selected=p.getSelectedObjects()
            if #selected~=1 then return warn(p,"Сначала выделите одну цель на столе") end
            local found=false
            for i,v in ipairs(S.units) do
                if selected[1].getGUID()==v.guid then S.target=i; found=true; focus(v);break end
            end
            if not found then return warn(p,"Фигурка не участвует в бою") end
        else play(p,key) end
    else return warn(p,"Сейчас ходит "..actor().name) end
    update()
end
