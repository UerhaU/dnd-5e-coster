-- Test adapter for TTS API. The actual callbacks come from the exported object.
local roots={{tag="Panel",attributes={id="workshop"}}}
local library={{name="table",url="test"}}
local fields={}
local function register(all)
    for _,n in ipairs(all) do
        assert(not fields[n.attributes.id])
        fields[n.attributes.id]=n.attributes
        register(n.children or {})
    end
end
UI={
    getXmlTable=function() return roots end,
    getCustomAssets=function() return library end,
    setXmlTable=function(nodes,assets)
        roots=nodes; library=assets or library
        fields={}; register(roots)
    end,
    setAttributes=function(id,attrs)
        for k,v in pairs(attrs) do fields[id][k]=v end
    end
}
local menu={}
self={getGUID=function() return "abcdef" end,addContextMenuItem=function(_,fn) table.insert(menu,fn);restore=fn end}
Wait={frames=function(fn) fn() end,condition=function(fn) fn() end}
Grid={sizeX=1.4516077,sizeY=1.4516077}
local function token(id,x,z)
    return {getGUID=function() return id end, getPosition=function() return {x=x*Grid.sizeX,z=z*Grid.sizeY} end, highlightOn=function() end}
end
local selected=token("u1",0,0)
local objects={u1=selected,u2=token("u2",1,1)}
function getObjectFromGUID(g) return objects[g] end
local host={color="White",host=true,getSelectedObjects=function()return {selected} end}
local guest={color="Red",host=false}
Player={getPlayers=function()return {guest,host}end,White=host}
local msg
function broadcastToColor(t) msg=t end
function broadcastToAll(t) msg=t end
local function click(key,p)
    local f=fields[prefix..key]
    assert(f and f.onClick=="abcdef/kosterClick",key)
    kosterClick(p or host,nil,f.id)
end
local function bind()
    click("bind")
    selected=objects.u2
    click("bind")
    click("start")
end
