import type { LuauEnv } from "./check";

export interface LuauExample {
  id: string;
  title: string;
  env: LuauEnv;
  code: string;
}

/** Starting points for /play. Each one runs as written; the roblox-lite ones need the prelude. */
export const EXAMPLES: LuauExample[] = [
  {
    id: "hello",
    title: "Hello, coins",
    env: "luau",
    code: `local coins = 5
coins += 2
print("Coins:", coins)
print(\`You have {coins} coins, worth {coins * 10} points\`)`,
  },
  {
    id: "tables",
    title: "Tables and loops",
    env: "luau",
    code: `local prices = { wrench = 25, shield = 40, boots = 15 }
local wallet = 50

for item, price in prices do
	local verdict = if price <= wallet then "can buy" else "too expensive"
	print(item, price, verdict)
end

local queue = { "Ada", "Kai", "Mo" }
table.insert(queue, "Zoe")
print(#queue, "players waiting; first is", queue[1])`,
  },
  {
    id: "functions",
    title: "Functions and closures",
    env: "luau",
    code: `local function makeCounter(start: number)
	local count = start
	return function(step: number?)
		count += step or 1
		return count
	end
end

local next = makeCounter(10)
print(next())
print(next(5))
print(next())`,
  },
  {
    id: "class",
    title: "A class with a metatable",
    env: "luau",
    code: `local Pad = {}
Pad.__index = Pad

function Pad.new(name: string, value: number)
	return setmetatable({ name = name, value = value, collected = 0 }, Pad)
end

function Pad:collect()
	self.collected += 1
	return self.value
end

local pad = Pad.new("North pad", 5)
local total = 0
for _ = 1, 3 do
	total += pad:collect()
end
print(pad.name, "paid", total, "after", pad.collected, "touches")`,
  },
  {
    id: "errors",
    title: "Errors and pcall",
    env: "luau",
    code: `local function spend(balance: number, cost: number)
	if cost > balance then
		error(\`cannot spend {cost}, only {balance} left\`)
	end
	return balance - cost
end

local ok, result = pcall(spend, 10, 25)
print(ok, result)

print(spend(10, 4))
print(spend(10, 25)) -- this one stops the script: read the line number below`,
  },
  {
    id: "task",
    title: "task.wait and a countdown",
    env: "roblox-lite",
    code: `-- task.wait runs on a virtual clock here, so this finishes at once.
for seconds = 3, 1, -1 do
	print("Round starts in", seconds)
	task.wait(1)
end
print("Go! Elapsed:", math.round(time()))

task.delay(2, function()
	print("Drone launched 2 seconds into the round")
end)`,
  },
  {
    id: "instances",
    title: "Instances and attributes",
    env: "roblox-lite",
    code: `local beacon = Instance.new("Part")
beacon.Name = "Beacon"
beacon.Parent = workspace

beacon:GetAttributeChangedSignal("Health"):Connect(function()
	print("Beacon health is now", beacon:GetAttribute("Health"))
end)

print(workspace.Beacon.Name, typeof(beacon))

-- Instance events are deferred, as in Roblox: handlers run at the next
-- resumption point, so wait a frame after each change to see it.
beacon:SetAttribute("Health", 100)
task.wait()
beacon:SetAttribute("Health", 75)
task.wait()`,
  },
  {
    id: "vectors",
    title: "Vector3 distance checks",
    env: "roblox-lite",
    code: `local coin = Vector3.new(10, 3, 4)
local player = Vector3.new(2, 3, -2)
local MAX_DISTANCE = 12

local distance = (coin - player).Magnitude
print("Distance:", distance)
print(if distance <= MAX_DISTANCE then "Pick up the coin" else "Too far: reject the touch")`,
  },
];

export function getExample(id: string): LuauExample | undefined {
  return EXAMPLES.find((e) => e.id === id);
}
