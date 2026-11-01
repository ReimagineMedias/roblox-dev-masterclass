--[[
	roblox-lite.luau: a tiny prelude loaded before learner code.
	THIS IS LUAU, NOT ROBLOX. The language, standard library and error messages
	come from the real luau-lang/luau VM; below is a small imitation of a few
	Roblox engine APIs so beginner lessons can run in a browser:
	  task      spawn / defer / delay / wait / cancel on a VIRTUAL clock
	  Vector3   Luau's native vector type (3 x float32, as in Roblox) + members
	  CFrame    position + rotation: new, Angles, lookAt, *, +, LookVector
	  Instance  Instance.new, Name / Parent / children, attributes, Changed
	  Signal    Connect / Once / Wait / Fire, Connection:Disconnect
	  game      game:GetService("Players" | "Workspace"); nothing else exists
	Virtual clock: nothing really sleeps. Each 1/60 s frame resumes every thread
	whose wait/delay has elapsed (by wake time, then scheduling order); after
	each such resumption the task.defer queue is drained. task.spawn resumes
	immediately. See https://create.roblox.com/docs/reference/engine/libraries/task
	Scripts that wait forever are stopped by the runner's real-time timeout.
	Host contract: called with (reportError, setVectorMetatable); returns
	(exports, driver). The host installs `exports` as globals, then calls
	driver(mainChunk).
]]

local reportError, setVectorMetatable = ...

-- Fake engine types register here so typeof() can answer like Roblox. The host
-- compiles learner code with the typeof fastcall disabled so this is used.
local classOf = setmetatable({}, { __mode = "k" })
local rawtypeof = typeof
local function robloxTypeof(value: any): string
	local t = rawtypeof(value)
	if t == "vector" then return "Vector3" end
	return if t == "table" and classOf[value] then classOf[value] else t
end

--------------------------------------------------------------------------------
-- task: deterministic scheduler on a virtual clock
--------------------------------------------------------------------------------
local FRAME = 1 / 60
local frame = 0 -- frames elapsed since the script started
local now = 0 -- virtual seconds (frame * FRAME)
local seq = 0 -- tie-breaker: scheduling order
local sleeping = {} -- { co, wake, seq, start? (wait) | args? (delay) }
local deferred = {} -- FIFO of { co, args }

local function resumeThread(co: thread, ...)
	if coroutine.status(co) ~= "suspended" then return end
	local ok, err = coroutine.resume(co, ...)
	-- Like Roblox: an error kills only this thread; the others keep running.
	if not ok then reportError(err) end
end

-- A "resumption point": resume a thread from the scheduler, then run every
-- deferred thread, including ones deferred while draining.
local function resumeTop(co: thread, ...)
	resumeThread(co, ...)
	local i = 1
	while deferred[i] do
		local item = deferred[i]
		i += 1
		resumeThread(item.co, table.unpack(item.args, 1, item.args.n))
	end
	table.clear(deferred)
end

local function toThread(fn: any): thread
	if type(fn) == "thread" then return fn end
	if type(fn) == "function" then return coroutine.create(fn) end
	error(`expected a function or thread, got {robloxTypeof(fn)}`, 3)
end

local task = {}

function task.spawn(fn: any, ...): thread
	local co = toThread(fn)
	resumeThread(co, ...)
	return co
end
function task.defer(fn: any, ...): thread
	local co = toThread(fn)
	table.insert(deferred, { co = co, args = table.pack(...) })
	return co
end
function task.delay(duration: number?, fn: any, ...): thread
	local co = toThread(fn)
	seq += 1
	table.insert(sleeping, { co = co, wake = now + math.max(duration or 0, 0), seq = seq, args = table.pack(...) })
	return co
end

-- Yields until the first frame at least `duration` seconds later; returns the
-- virtual time that actually elapsed (task.wait() is one frame, ~0.0167).
function task.wait(duration: number?): number
	seq += 1
	table.insert(sleeping, { co = coroutine.running(), wake = now + math.max(duration or 0, 0), seq = seq, start = now })
	return coroutine.yield()
end
function task.cancel(co: thread)
	for i = #sleeping, 1, -1 do
		if sleeping[i].co == co then table.remove(sleeping, i) end
	end
	for _, item in deferred do
		if item.co == co then item.co = coroutine.create(function() end) end
	end
	if coroutine.status(co) == "suspended" then coroutine.close(co) end
end

-- One Heartbeat: advance the clock and resume everything that is due. Idle
-- frames are skipped, so task.wait(60) costs nothing.
local function heartbeat()
	local nextWake = math.huge
	for _, e in sleeping do
		nextWake = math.min(nextWake, e.wake)
	end
	frame = math.max(frame + 1, math.ceil(nextWake / FRAME - 1e-9))
	now = frame * FRAME

	local due = {}
	for i = #sleeping, 1, -1 do
		if sleeping[i].wake <= now + 1e-9 then table.insert(due, table.remove(sleeping, i)) end
	end
	table.sort(due, function(a, b)
		if a.wake ~= b.wake then return a.wake < b.wake end
		return a.seq < b.seq
	end)
	for _, e in due do
		if e.args then
			resumeTop(e.co, table.unpack(e.args, 1, e.args.n)) -- task.delay
		else
			resumeTop(e.co, now - e.start) -- task.wait returns elapsed time
		end
	end
end

--------------------------------------------------------------------------------
-- Vector3: Luau's native vector type. Arithmetic (+ - * / unary -), ==, and
-- .X/.Y/.Z are built into the VM; the metatable adds the Roblox members.
--------------------------------------------------------------------------------
-- Shortest decimal that round-trips through float32, so 0.1 prints as "0.1".
local function fmt32(x: number): string
	local f = vector.create(x, 0, 0).x -- round to float32 first
	for digits = 1, 9 do
		local n = tonumber(string.format(`%.{digits}g`, f)) :: number
		if vector.create(n, 0, 0).x == f then return tostring(n) end
	end
	return tostring(f)
end

local Vector3 = {
	zero = vector.create(0, 0, 0),
	one = vector.create(1, 1, 1),
	xAxis = vector.create(1, 0, 0),
	yAxis = vector.create(0, 1, 0),
	zAxis = vector.create(0, 0, 1),
}
function Vector3.new(x: number?, y: number?, z: number?): vector
	return vector.create(x or 0, y or 0, z or 0)
end

local vectorProps = { Magnitude = vector.magnitude, Unit = vector.normalize }
local vectorMethods = {
	Dot = vector.dot,
	Cross = vector.cross,
}
setVectorMetatable(table.freeze({
	__index = function(v, key)
		local prop = vectorProps[key]
		if prop then return prop(v) end
		return vectorMethods[key] or error(`{key} is not a valid member of Vector3`, 2)
	end,
	__tostring = function(v) return `{fmt32(v.X)}, {fmt32(v.Y)}, {fmt32(v.Z)}` end,
	__metatable = "The metatable is locked",
}))

--------------------------------------------------------------------------------
-- CFrame: position + 3x3 rotation matrix, row-major r[1..9]
--------------------------------------------------------------------------------
local CFrame = {}
local CFrameMeta = { __metatable = "The metatable is locked" }
local IDENTITY = table.freeze({ 1, 0, 0, 0, 1, 0, 0, 0, 1 })

local function makeCFrame(p: vector, r: { number })
	local cf = setmetatable({ _p = p, _r = r }, CFrameMeta)
	classOf[cf] = "CFrame"
	return cf
end

local function rotate(r: { number }, v: vector): vector
	return vector.create(
		r[1] * v.x + r[2] * v.y + r[3] * v.z,
		r[4] * v.x + r[5] * v.y + r[6] * v.z,
		r[7] * v.x + r[8] * v.y + r[9] * v.z
	)
end

-- CFrame.new(), CFrame.new(x, y, z), CFrame.new(pos), CFrame.new(pos, lookAt)
function CFrame.new(x: any?, y: any?, z: number?)
	if x == nil then return makeCFrame(Vector3.zero, IDENTITY) end
	if type(x) == "vector" then
		return if type(y) == "vector" then CFrame.lookAt(x, y) else makeCFrame(x, IDENTITY)
	end
	return makeCFrame(vector.create(x, y or 0, z or 0), IDENTITY)
end
function CFrame.lookAt(at: vector, target: vector, up: vector?)
	local look = vector.normalize(target - at)
	local right = vector.normalize(vector.cross(look, up or Vector3.yAxis))
	local realUp = vector.cross(right, look)
	-- matrix columns: right, up, -look
	return makeCFrame(at, { right.x, realUp.x, -look.x, right.y, realUp.y, -look.y, right.z, realUp.z, -look.z })
end

-- Same convention as Roblox CFrame.Angles / fromEulerAnglesXYZ: R = Rx * Ry * Rz.
function CFrame.Angles(rx: number, ry: number, rz: number)
	local cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
	return makeCFrame(Vector3.zero, {
		cy * cz, -cy * sz, sy,
		cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy,
		sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy,
	})
end

local cframeProps = {
	Position = function(cf) return cf._p end,
	LookVector = function(cf) return vector.create(-cf._r[3], -cf._r[6], -cf._r[9]) end,
}
function CFrameMeta.__index(cf, key)
	local prop = cframeProps[key]
	return if prop then prop(cf) else error(`{key} is not a valid member of CFrame`, 2)
end
-- cf * Vector3 transforms a point into world space; cf * cf composes.
function CFrameMeta.__mul(a, b)
	if type(b) == "vector" then return a._p + rotate(a._r, b) end
	local ar, br, m = a._r, b._r, {}
	for row = 0, 2 do
		for col = 1, 3 do
			m[row * 3 + col] = ar[row * 3 + 1] * br[col] + ar[row * 3 + 2] * br[3 + col] + ar[row * 3 + 3] * br[6 + col]
		end
	end
	return makeCFrame(a._p + rotate(a._r, b._p), m)
end
function CFrameMeta.__add(a, v) return makeCFrame(a._p + v, a._r) end
function CFrameMeta.__tostring(cf)
	local parts = { fmt32(cf._p.x), fmt32(cf._p.y), fmt32(cf._p.z) }
	for i = 1, 9 do
		parts[3 + i] = fmt32(cf._r[i])
	end
	return table.concat(parts, ", ")
end

--------------------------------------------------------------------------------
-- Signal (RBXScriptSignal look-alike)
--------------------------------------------------------------------------------
-- Signal.new() runs handlers immediately via task.spawn, like the popular
-- GoodSignal module. Instance events are deferred, like Roblox with the
-- recommended Workspace.SignalBehavior = Deferred: handlers run at the next
-- resumption point, after the code that changed the property.
local Signal = {}
Signal.__index = Signal
local Connection = {}
Connection.__index = Connection

local function newSignal(deferredFire: boolean)
	local s = setmetatable({ _handlers = {}, _deferred = deferredFire }, Signal)
	classOf[s] = "RBXScriptSignal"
	return s
end
function Signal:Connect(fn: (...any) -> ())
	local c = setmetatable({ Connected = true, _fn = fn, _signal = self }, Connection)
	classOf[c] = "RBXScriptConnection"
	table.insert(self._handlers, c)
	return c
end
function Signal:Once(fn: (...any) -> ())
	local c
	c = self:Connect(function(...)
		c:Disconnect()
		fn(...)
	end)
	return c
end

-- Yields the calling thread until the next Fire and returns its arguments.
function Signal:Wait()
	local co = coroutine.running()
	self:Once(function(...) task.spawn(co, ...) end)
	return coroutine.yield()
end
function Signal:Fire(...)
	local fire = if self._deferred then task.defer else task.spawn
	for _, c in table.clone(self._handlers) do
		if c.Connected then fire(c._fn, ...) end
	end
end
function Connection:Disconnect()
	if not self.Connected then return end
	self.Connected = false
	local list = self._signal._handlers
	table.remove(list, table.find(list, self))
end

--------------------------------------------------------------------------------
-- Instance: Name / ClassName / Parent tree, attributes, Changed events.
-- Other properties (part.Anchored = true) are stored as-is, without type
-- checks. Reading an unknown member looks for a child with that name, then
-- errors like Roblox.
--------------------------------------------------------------------------------
local state = setmetatable({}, { __mode = "k" }) -- instance proxy -> internal state
local InstanceMeta = { __metatable = "The metatable is locked" }
local methods = {}
local classMethods = {} -- ClassName -> extra methods (GetService, ...)
local NOT_IN_BROWSER = "is not available in the browser runner (this is Luau, not Roblox)"

local function newInstance(className: string, parent: any?)
	local self = setmetatable({}, InstanceMeta)
	state[self] = {
		props = { Name = className, ClassName = className },
		children = {},
		attributes = {},
		attributeSignals = {},
		events = { Changed = newSignal(true), ChildAdded = newSignal(true) },
	}
	classOf[self] = "Instance"
	if parent ~= nil then self.Parent = parent end
	return self
end

function InstanceMeta.__index(self, key)
	local s = state[self]
	local v = s.props[key] or s.events[key] or methods[key] or (classMethods[s.props.ClassName] or {})[key]
	if v ~= nil or key == "Parent" then return v end
	local child = methods.FindFirstChild(self, key)
	if child then return child end
	if s.props.ClassName == "DataModel" or s.props.ClassName == "Players" then
		error(`{key} {NOT_IN_BROWSER}`, 2)
	end
	error(`{key} is not a valid member of {s.props.ClassName} "{s.props.Name}"`, 2)
end

function InstanceMeta.__newindex(self, key, value)
	local s = state[self]
	if s.destroyed then error(`The Parent property of {s.props.Name} is locked`, 2) end
	if key == "ClassName" then error("Unable to assign property ClassName. Property is read only", 2) end
	if s.props[key] == value then return end
	if key == "Parent" then
		local old = s.props.Parent
		if old then
			local siblings = state[old].children
			table.remove(siblings, table.find(siblings, self))
		end
		if value then table.insert(state[value].children, self) end
	end
	s.props[key] = value
	if key == "Parent" and value then state[value].events.ChildAdded:Fire(self) end
	s.events.Changed:Fire(key)
end

function InstanceMeta.__tostring(self) return state[self].props.Name end
function methods.FindFirstChild(self, name: string)
	for _, child in state[self].children do
		if state[child].props.Name == name then return child end
	end
	return nil
end
function methods.GetChildren(self) return table.clone(state[self].children) end
function methods.IsA(self, className: string)
	return className == "Instance" or state[self].props.ClassName == className
end
function methods.Destroy(self)
	for _, child in methods.GetChildren(self) do
		child:Destroy()
	end
	self.Parent = nil
	state[self].destroyed = true
end
function methods.SetAttribute(self, name: string, value: any)
	local s = state[self]
	if s.attributes[name] == value then return end
	s.attributes[name] = value
	if s.attributeSignals[name] then s.attributeSignals[name]:Fire() end
end
function methods.GetAttribute(self, name: string) return state[self].attributes[name] end
function methods.GetAttributeChangedSignal(self, name: string)
	local signals = state[self].attributeSignals
	signals[name] = signals[name] or newSignal(true)
	return signals[name]
end

--------------------------------------------------------------------------------
-- game, workspace and the Players service (no players exist in a browser)
--------------------------------------------------------------------------------
local game = newInstance("DataModel")
game.Name = "Game"
local workspace = newInstance("Workspace", game)
local Players = newInstance("Players", game)
state[Players].events.PlayerAdded = newSignal(true) -- never fires here

classMethods.DataModel = {
	GetService = function(_, name: string)
		if name == "Players" then return Players end
		if name == "Workspace" then return workspace end
		error(`Service "{name}" {NOT_IN_BROWSER}. Only Players and Workspace are stubbed.`, 2)
	end,
}
classMethods.Players = { GetPlayers = function() return {} end }

--------------------------------------------------------------------------------
-- Exports: the host copies these into the globals learner code sees. Library
-- tables are frozen so one lesson cannot break them for the rest of the run.
--------------------------------------------------------------------------------
local exports = {
	typeof = robloxTypeof,
	time = function(): number return now end, -- virtual seconds since start
	task = table.freeze(task),
	Vector3 = table.freeze(Vector3),
	CFrame = table.freeze(CFrame),
	Instance = table.freeze({ new = newInstance }),
	Signal = table.freeze({ new = function() return newSignal(false) end }),
	game = game,
	workspace = workspace,
	_G = {}, -- Roblox's _G is a plain shared table, not the global environment
}

-- The driver: run the learner chunk as the first task thread, then keep
-- stepping the virtual clock while anything is waiting.
local function driver(main: () -> ())
	resumeTop(coroutine.create(main))
	while #sleeping > 0 do
		heartbeat()
	end
end

return exports, driver
