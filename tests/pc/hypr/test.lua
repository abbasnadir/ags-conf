-- Runs before.lua and shell.lua with a Hyprland that only writes down what it is told, and says which lines never ran.
--   lua test.lua <folder with both>
-- Every line is "ok <name>", "FAIL <name>: <why>" or "never <file>:<line> <text>".
local folder = arg[1]
local home = os.tmpname()
os.remove(home)
os.execute("mkdir -p '" .. home .. "/.cache/ags-shell' '" .. home .. "/.config/hypr' '" .. home .. "/it'\\''s here/hypr'")

-- ---------------------------------------------------------------- what runs

local lines, called, chunks = {}, {}, {}
local function file_of(info)
	return info.source:match("^@.*/(%a+%.lua)$")
end
debug.sethook(function(event, line)
	local info = debug.getinfo(2, "S")
	local file = info.source:sub(1, #folder + 1) == "@" .. folder and file_of(info)
	if not file then
		return
	end
	if event == "line" then
		lines[file .. ":" .. line] = true
	elseif not called[file .. ":" .. info.linedefined] then
		called[file .. ":" .. info.linedefined] = true
		for active in pairs(debug.getinfo(2, "L").activelines or {}) do
			chunks[file .. ":" .. active] = true
		end
	end
end, "cl")

-- ---------------------------------------------------------------- a Hyprland that only writes down

local env, bound, told, started, config
local real_dofile = dofile
os.getenv = function(name)
	return env[name]
end

local function same_keys(a, b)
	return a:lower():gsub("%s", "") == b:lower():gsub("%s", "")
end
local what = setmetatable({}, { __mode = "k" })
local function dispatcher(name)
	return function(...)
		-- What Hyprland returns isn't a table, so neither is this.
		local result = io.open("/dev/null")
		what[result] = { name, ... }
		return result
	end
end

-- `compiled` is what the shell wrote. Without `before`, the config doesn't load before.lua.
local function start(compiled, more)
	more = more or {}
	env = more.env or { HOME = home }
	bound, told, started, config, ags_keys, dofile = {}, {}, {}, {}, nil, real_dofile
	local path = (env.XDG_CACHE_HOME or home .. "/.cache") .. "/ags-shell/hyprland.lua"
	os.remove(path)
	if compiled then
		local file = assert(io.open(path, "w"))
		file:write(compiled)
		file:close()
	end
	hl = {
		bind = function(keys, action, opts)
			if action == nil then
				error("no dispatcher", 2)
			end
			local bind = { keys = keys, action = action, opts = opts }
			bind.unbind = function(self)
				for i, b in ipairs(bound) do
					if b == self then
						return table.remove(bound, i)
					end
				end
				error("it's gone")
			end
			bound[#bound + 1] = bind
			return bind
		end,
		unbind = function(keys)
			for i = #bound, 1, -1 do
				if type(keys) == "string" and type(bound[i].keys) == "string" and same_keys(bound[i].keys, keys) then
					table.remove(bound, i)
				end
			end
		end,
		define_submap = function(_, ...)
			for _, arg in ipairs({ ... }) do
				if type(arg) == "function" then
					arg()
				end
			end
		end,
		config = function(values)
			config[#config + 1] = values
		end,
		layer_rule = function(rule)
			told[#told + 1] = rule.name
		end,
		on = function(_, fn)
			started[#started + 1] = fn
		end,
		exec_cmd = function(command)
			told[#told + 1] = command
		end,
		dsp = {
			version = 1,
			exec_cmd = dispatcher("exec_cmd"),
			focus = dispatcher("focus"),
			submap = dispatcher("submap"),
			window = { close = dispatcher("close"), move = dispatcher("move") },
			workspace = { toggle_special = dispatcher("toggle_special") },
		},
	}
	if more.before ~= false then
		real_dofile(folder .. "/before.lua")
	end
end
local function shell()
	real_dofile(folder .. "/shell.lua")
end

-- What is on these keys, as text
local function on(keys)
	local found = {}
	for _, b in ipairs(bound) do
		if type(b.keys) == "string" and same_keys(b.keys, keys) then
			local action = what[b.action] or { "function" }
			found[#found + 1] = action[1] .. " " .. (type(action[2]) == "table" and tostring(action[2].workspace) or tostring(action[2]))
		end
	end
	return table.concat(found, ", ")
end

-- The list that the Customize window gets
local function saved()
	local path = home .. "/keys.json"
	ags_keys.save(path)
	local file = assert(io.open(path))
	local text = file:read("a")
	file:close()
	return text
end

local function write(name, text)
	local file = assert(io.open(home .. "/" .. name, "w"))
	file:write(text)
	file:close()
	return home .. "/" .. name
end

local function equal(got, expected, about)
	if got ~= expected then
		error(("%sgot “%s”, expected “%s”"):format(about and about .. ": " or "", tostring(got), tostring(expected)), 2)
	end
end
local function has(text, part)
	if not tostring(text):find(part, 1, true) then
		error(("“%s” doesn't have “%s”"):format(text, part), 2)
	end
end
local function test(name, run)
	local fine, why = xpcall(run, function(e)
		return tostring(e):gsub("\n.*", "")
	end)
	print(fine and "ok " .. name or "FAIL " .. name .. ": " .. why)
end

-- ---------------------------------------------------------------- before.lua

local exec = function(command)
	return hl.dsp.exec_cmd(command)
end

test("without anything from the shell, a config works as it is written", function()
	for _, compiled in ipairs({ false, "this isn't Lua", "return 5", "return { changes = 1, binds = 2 }", "error('x')", "return os.execute('touch " .. home .. "/evil')" }) do
		start(compiled)
		hl.bind("SUPER + T", exec("kitty"))
		shell()
		equal(on("SUPER + T"), "exec_cmd kitty")
		equal(#bound, 1)
	end
	equal(io.open(home .. "/evil"), nil)
	start("return { changes = { ['super + t'] = 'SUPER + Z' } }", { env = { HOME = "/no", XDG_CACHE_HOME = home .. "/.cache", XDG_CONFIG_HOME = home } })
	hl.bind("SUPER + T", exec("kitty"))
	shell()
	equal(on("SUPER + Z"), "exec_cmd kitty")
end)

test("changed shortcuts are in use from the start, in every spelling", function()
	start("return { changes = { ['super + shift + q'] = 'SUPER + F1', ['ctrl + alt + x'] = '', [1] = 'a', ['super + a'] = 5 } }")
	hl.bind("shift+ Mod4 +Q", exec("one"))
	local nothing = hl.bind("Control + MOD1 + X + ", exec("two"))
	hl.bind("SUPER + A", exec("three"))
	equal(on("SUPER + F1"), "exec_cmd one")
	equal(on("SUPER + A"), "exec_cmd three")
	equal(#bound, 2)
	equal(type(nothing), "table", "the config may keep what it gets")
end)

test("an error is in the line of the config, and only when it matters", function()
	start("return { changes = { ['super + a'] = '', ['super + b'] = 'SUPER + F2' }, binds = { { 'SUPER + F2', 'run', 'x' }, { 'SUPER + C', 'run', 'x' }, 5, { 5 } } }")
	local path = write("broken.lua", "\n\nhl.bind('SUPER + Y', hl.dsp.exec_cmd(gone))\n")
	local fine, why = pcall(real_dofile, path)
	equal(fine, false)
	has(why, "broken.lua:3: no dispatcher")
	for _, keys in ipairs({ "SUPER + A", "SUPER + B", "SUPER + C" }) do
		equal(hl.bind(keys, exec(nil)), nil)
	end
	equal(#bound, 0)
end)

test("the same keys two times are told apart by what they do", function()
	start()
	local function add()
		local two = function()
			hl.exec_cmd("two")
		end
		hl.bind("SUPER + G", exec("one"))
		hl.bind("SUPER + G", two)
		hl.bind("SUPER + G", exec("one"))
		hl.bind("SUPER + G", load("return 1"))
		hl.bind("SUPER + H", hl.dsp.focus({ workspace = 1, more = { true } }))
		hl.bind("SUPER + H", hl.dsp.focus({ workspace = 2 }))
	end
	add()
	local ids = {}
	for id in saved():gmatch('"id":"(super %+ g @[^"]*)"') do
		ids[#ids + 1] = id
	end
	equal(#ids, 4)
	equal(ids[3], ids[1] .. " #2")
	-- The first one only gets this name when the second one comes.
	start(("return { changes = { [%q] = 'SUPER + F3', [%q] = 'SUPER + F4' } }"):format(ids[1], ids[2]))
	add()
	equal(on("SUPER + F3"), "exec_cmd one")
	equal(on("SUPER + F4"), "function nil")
	equal(on("SUPER + G"), "exec_cmd one, function nil")
end)

test("shortcuts of a submap are listed, and keep working", function()
	start("return { changes = { escape = 'F1' } }")
	hl.define_submap("moving", "reset", function()
		hl.bind("Escape", hl.dsp.submap("reset"))
	end)
	hl.define_submap("ags-record", function()
		hl.bind("A", exec("record"))
	end)
	equal(on("Escape"), "submap reset")
	has(saved(), '"moving: escape"')
	equal(saved():find("record"), nil)
	local fine, why = pcall(hl.define_submap, "wrong", function()
		error("my mistake", 0)
	end)
	equal(fine, false)
	equal(why, "my mistake")
	-- What comes after it isn't in the submap.
	hl.bind("SUPER + E", exec("e"))
	has(saved(), '"id":"super + e"')
end)

test("keys that are removed again, and those that aren't text", function()
	start()
	hl.bind("SUPER + K", exec("k"))
	hl.bind("SUPER + L", exec("l"))
	hl.unbind("Super+K")
	equal(on("SUPER + K"), "")
	equal(saved():find("super + k", 1, true), nil)
	hl.bind({ "a" }, exec("table"))
	hl.unbind({ "a" })
	equal(#bound, 2)
end)

test("the shell takes keys, gives them back, and changes them", function()
	start()
	hl.bind("SUPER + R", exec("wofi"))
	ags_keys.own("super + R", exec("shell"))
	equal(on("SUPER + R"), "exec_cmd shell")
	has(saved(), '"taken":true')
	ags_keys.own("SUPER + R", exec("shell again"))
	equal(on("SUPER + R"), "exec_cmd shell again")
	hl.bind("SUPER + r", exec("later"))
	equal(on("SUPER + R"), "exec_cmd shell again")
	ags_keys.free("SUPER + R")
	equal(on("SUPER + R"), "exec_cmd wofi, exec_cmd later")
	ags_keys.free("SUPER + N")
	hl.bind("SUPER + W", exec("w"))
	ags_keys.change("super + w", "SUPER + V")
	equal(on("SUPER + V") .. on("SUPER + W"), "exec_cmd w")
	ags_keys.change("super + w", "")
	equal(on("SUPER + V") .. on("SUPER + W"), "")
	ags_keys.change("super + w")
	equal(on("SUPER + W"), "exec_cmd w")
	ags_keys.change("nothing", "A")
end)

test("the list has everything that the Customize window shows", function()
	start()
	dofile(write("own.lua", "hl.bind('SUPER + F', hl.dsp.exec_cmd('firefox'), { description = 'A \"web\"\\n browser' })\nhl.bind('SUPER + 3', function() return 'last line' end)"))
	pcall(dofile, "relative.lua")
	hl.bind("SUPER + 1", hl.dsp.focus({ workspace = 1 / 0, inner = { deep = { deeper = 1 } }, yes = true }), { desc = 5 })
	local long = { "return function()" }
	for i = 1, 120 do
		long[#long + 1] = "local a" .. i % 9 .. " = 1"
	end
	hl.bind("SUPER + 2", real_dofile(write("long.lua", table.concat(long, "\n") .. "\nend")))
	local json = saved()
	for _, part in ipairs({ '"label":"A \\u0022web\\u0022\\u000a browser"', '"files":["' .. home .. '/own.lua"]', '"yes":true', '"workspace":"inf"', '"line":1', '"name":"exec_cmd"', '"arg":"firefox"', "return 'last line' end" }) do
		has(json, part)
	end
	ags_keys.save("/no/such/folder/keys.json")
end)

-- ---------------------------------------------------------------- shell.lua

local ALL = [[return {
	colors = { primary = "aabbcc", tertiary = "112233", outline_variant = "445566", shadow = "000000" },
	binds = {
		{ "SUPER + A", "request", "toggle sidebar" },
		{ "SUPER + B", "request", "x; evil" },
		{ "SUPER + C", "run", "mine" },
		{ "XF86AudioRaiseVolume", "run", "louder" },
		{ "XF86AudioMute", "run", "quiet" },
		{ "SUPER + D", "go", 4 },
		{ "SUPER + E", "go", 1.5 },
		{ "SUPER + F", "magic", "notes" },
		{ "SUPER + G", "move", "name:mail" },
		{ "SUPER + H", "level", "volume up" },
		{ "SUPER + I", "level", "nothing" },
		{ "SUPER + J", "no kind", "x" },
		{ 5, "run", "x" },
		"nothing",
	},
}]]

test("what the shell compiled is in Hyprland, with and without before.lua", function()
	for _, before in ipairs({ true, false }) do
		start(ALL, { before = before })
		hl.bind("SUPER + C", exec("from the config"))
		shell()
		equal(on("SUPER + A"), "exec_cmd ags request toggle sidebar")
		equal(on("SUPER + C"), "exec_cmd mine")
		equal(on("SUPER + D") .. on("SUPER + F") .. on("SUPER + G"), "focus 4toggle_special notesmove name:mail")
		has(on("SUPER + H"), "wpctl set-volume -l 1.0 @DEFAULT_AUDIO_SINK@ 5%+")
		for _, keys in ipairs({ "SUPER + B", "SUPER + E", "SUPER + I", "SUPER + J" }) do
			equal(on(keys), "", keys)
		end
		equal(#bound, 8)
		for _, b in ipairs(bound) do
			if b.keys == "XF86AudioRaiseVolume" then
				equal(b.opts.locked and b.opts.repeating, true)
			elseif b.keys == "XF86AudioMute" then
				equal(b.opts.locked and not b.opts.repeating, true)
			elseif b.keys == "SUPER + C" then
				equal(b.opts, nil)
			end
		end
		equal(config[#config].general.col.inactive_border, "rgba(445566aa)")
	end
end)

test("wrong colors change nothing", function()
	for _, colors in ipairs({ "{}", "{ primary = 'red' }", "5" }) do
		start("return { colors = " .. colors .. " }")
		shell()
		equal(#config, 1)
	end
end)

test("the volume has a sound when there is one", function()
	start()
	shell()
	equal(what[(ags_level("volume up"))][2]:find("paplay"), nil)
	equal(ags_level("nothing"), nil)
	start(nil, { env = { HOME = home, XDG_CONFIG_HOME = home .. "/it's here" } })
	write("it's here/hypr/drop.wav", "")
	shell()
	has(what[(ags_level("volume down"))][2], "paplay '" .. home .. "/it'\\''s here/hypr/drop.wav'")
	has(what[(ags_level("brightness down"))][2], "light -U 5")
	has(what[(ags_level("brightness up"))][2], "light -A 5")
end)

test("what is copied is remembered from the start", function()
	start()
	shell()
	started[1]()
	has(table.concat(told, "\n"), "--type image --watch cliphist store")
	has(table.concat(told, "\n"), "ags-lock")
end)

-- ---------------------------------------------------------------- what never ran

debug.sethook()
os.execute("rm -r '" .. home .. "'")
for _, name in ipairs({ "before.lua", "shell.lua" }) do
	local number = 0
	for line in io.lines(folder .. "/" .. name) do
		number = number + 1
		local at = name .. ":" .. number
		local is_function = not line:match("^%s*%-%-") and line:match("%f[%w]function%s*[%w_]*%(")
		if chunks[at] and not lines[at] or is_function and not called[at] then
			print("never " .. at .. " " .. line:match("^%s*(.*)"))
		end
	end
end
