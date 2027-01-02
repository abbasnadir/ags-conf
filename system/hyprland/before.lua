-- Lets the Customize window list and change the shortcuts in hyprland.lua.
-- Link it to ~/.config/hypr/ags/before.lua and make this the first line of hyprland.lua:
--   pcall(require, "ags.before")
-- Shortcuts keep working without the shell. Changed ones are read from ~/.cache/ags-shell/hyprland.lua.

local raw_bind, raw_unbind, raw_submap = hl.bind, hl.unbind, hl.define_submap

-- What the shell compiled from your settings. It is only data: with an empty environment there is nothing it could
-- call. Same in shell.lua, because each works without the other.
local function read_compiled()
	local cache = os.getenv("XDG_CACHE_HOME") or os.getenv("HOME") .. "/.cache"
	local ok, data = pcall(loadfile(cache .. "/ags-shell/hyprland.lua", "t", {}) or error)
	return ok and type(data) == "table" and data or {}
end

local changes = {}
local compiled = read_compiled()
for id, keys in pairs(type(compiled.changes) == "table" and compiled.changes or {}) do
	if type(id) == "string" and type(keys) == "string" then
		changes[id] = keys
	end
end

local MODS = { "SUPER", "CTRL", "ALT", "SHIFT" }
local NAMES = { SUPER = "SUPER", WIN = "SUPER", META = "SUPER", LOGO = "SUPER", MOD4 = "SUPER", CTRL = "CTRL", CONTROL = "CTRL", ALT = "ALT", MOD1 = "ALT", SHIFT = "SHIFT" }

-- Same text for every spelling of a shortcut: "Shift+Super+q" -> "super + shift + q"
local function canonical(keys)
	local mods, parts = {}, {}
	for text in keys:gmatch("[^+]+") do
		local part = text:match("^%s*(.-)%s*$")
		if NAMES[part:upper()] then
			mods[NAMES[part:upper()]] = true
		elseif part ~= "" then
			parts[#parts + 1] = part:lower()
		end
	end
	for i = #MODS, 1, -1 do
		if mods[MODS[i]] then
			table.insert(parts, 1, MODS[i]:lower())
		end
	end
	return table.concat(parts, " + ")
end

-- Keys that shell.lua binds later
local replaced = {}
for _, bind in ipairs(type(compiled.binds) == "table" and compiled.binds or {}) do
	if type(bind) == "table" and type(bind[1]) == "string" then
		replaced[canonical(bind[1])] = true
	end
end

-- Calls something as if from that place, so that Hyprland's error names the line of the config and not one in here.
local function call_from(place, fn, ...)
	local code = ("\n"):rep(place.currentline - 1) .. "local fn, args = ... return (fn(table.unpack(args, 1, args.n)))"
	return load(code, place.source, "t", { table = table })(fn, table.pack(...))
end

-- Files that Hyprland doesn't watch. It does so for the config and what that loads with `require`.
local files = {}
local raw_dofile = dofile
if raw_dofile then
	dofile = function(path, ...)
		if type(path) == "string" and path:sub(1, 1) == "/" then
			files[path] = true
		end
		return raw_dofile(path, ...)
	end
end

-- What each dispatcher was made from, to describe the shortcuts
local made = setmetatable({}, { __mode = "k" })

local function watch(namespace, path)
	for name, value in pairs(namespace) do
		if type(value) == "function" then
			namespace[name] = function(...)
				-- A command from a variable that is gone. hl.bind decides whether that matters.
				if name == "exec_cmd" and ... == nil then
					return nil
				end
				local result = value(...)
				if type(result) == "userdata" then
					made[result] = { name = path .. name, args = { ... } }
				end
				return result
			end
		elseif type(value) == "table" then
			watch(value, path .. name .. ".")
		end
	end
end
watch(hl.dsp, "")

-- Shortcuts of the config, in order: id, keys (as written), now ("" = off), taken (by the shell), place (in the config)
local list = {}
-- Shortcuts that only work in a submap. They are shown, but not changed, because their submap decides what they do.
local inner = {}
-- Shortcuts of the shell, by canonical keys
local own = {}

local function drop(bind)
	if bind then
		pcall(function()
			bind:unbind()
		end)
	end
end

local function apply(entry)
	drop(entry.bind)
	entry.bind = nil
	local keys = canonical(entry.now)
	entry.taken = own[keys] ~= nil
	if entry.now ~= "" and not entry.taken then
		entry.bind = raw_bind(entry.now, entry.action, entry.opts)
	end
	return entry.bind
end

-- Name of the submap that is being defined
local in_submap = nil
hl.define_submap = function(name, ...)
	local args = { ... }
	for i, arg in ipairs(args) do
		if type(arg) == "function" then
			args[i] = function(...)
				in_submap = name
				local fine, err = pcall(arg, ...)
				in_submap = nil
				if not fine then
					error(err, 0)
				end
			end
		end
	end
	return raw_submap(name, table.unpack(args))
end

-- The text of a Lua function, as it is written in the config
local function code_of(fn)
	local info = debug and debug.getinfo(fn, "S")
	local file = info and info.source:sub(1, 1) == "@" and io.open(info.source:sub(2))
	if not file then
		return nil
	end
	local lines, number = {}, 0
	for line in file:lines() do
		number = number + 1
		if number > info.lastlinedefined or #lines > 100 then
			break
		elseif number >= info.linedefined then
			lines[#lines + 1] = line
		end
	end
	file:close()
	return table.concat(lines, "\n"):match("function.*end")
end

-- Always the same text for the same value
local function flat(value)
	if type(value) ~= "table" then
		return tostring(value)
	end
	local parts = {}
	for k, v in pairs(value) do
		parts[#parts + 1] = tostring(k) .. "=" .. flat(v)
	end
	table.sort(parts)
	return "{" .. table.concat(parts, ",") .. "}"
end

-- Two shortcuts with the same keys are told apart by what they do. Their order changes when a line is deleted.
local function twin_id(keys, action)
	local from = made[action]
	local text = from and from.name .. flat(from.args) or type(action) == "function" and code_of(action) or ""
	local hash = 5381
	for i = 1, #text do
		hash = (hash * 33 + text:byte(i)) % 4294967296
	end
	local id, count = ("%s @%08x"):format(canonical(keys), hash), 1
	for _, entry in ipairs(list) do
		if entry.twin == id then
			count = count + 1
		end
	end
	return id, count > 1 and id .. " #" .. count or id
end

hl.bind = function(keys, action, opts)
	if in_submap or type(keys) ~= "string" then
		-- The shell has one of its own, to record keys.
		if type(keys) == "string" and action ~= nil and not tostring(in_submap):match("^ags%-") then
			local place = debug and debug.getinfo(2, "Sl") or { source = "", currentline = 0 }
			inner[#inner + 1] = { id = in_submap .. ": " .. canonical(keys), keys = keys, now = keys, action = action, opts = opts, place = place, submap = in_submap }
		end
		return raw_bind(keys, action, opts)
	end
	local id, twin = canonical(keys), nil
	local place = debug and debug.getinfo(2, "Sl") or { source = "", currentline = 0 }
	if action == nil then
		-- Deleted or replaced in the Customize window, so it doesn't matter that its command is missing.
		if changes[id] == "" or replaced[canonical(changes[id] or keys)] then
			return nil
		end
		return place.currentline > 0 and call_from(place, raw_bind, keys, action, opts) or nil
	end
	for _, other in ipairs(list) do
		if canonical(other.keys) == canonical(keys) then
			if not other.twin then
				other.twin, other.id = twin_id(keys, other.action)
				if changes[other.id] and changes[other.id] ~= other.now then
					other.now = changes[other.id]
					apply(other)
				end
			end
			twin, id = twin_id(keys, action)
		end
	end
	local entry = { id = id, twin = twin, keys = keys, now = changes[id] or keys, action = action, opts = opts, place = place }
	list[#list + 1] = entry
	local bind = apply(entry)
	if not bind then
		-- Configs may keep the result, so hand out one that does nothing.
		bind = raw_bind(keys, action, opts)
		drop(bind)
	end
	return bind
end

hl.unbind = function(keys, ...)
	if type(keys) == "string" then
		for i = #list, 1, -1 do
			if canonical(list[i].keys) == canonical(keys) then
				drop(list[i].bind)
				table.remove(list, i)
			end
		end
	end
	return raw_unbind(keys, ...)
end

local function encode(value, depth)
	if type(value) == "table" and depth < 3 then
		local parts = {}
		for k, v in pairs(value) do
			parts[#parts + 1] = encode(tostring(k), depth + 1) .. ":" .. encode(v, depth + 1)
		end
		return "{" .. table.concat(parts, ",") .. "}"
	elseif type(value) == "boolean" or type(value) == "number" and value - value == 0 then
		return tostring(value)
	end
	return '"' .. tostring(value):gsub('[%c"\\]', function(c)
		return string.format("\\u%04x", c:byte())
	end) .. '"'
end

-- Used by shared/services/desktop/shortcuts/shortcuts.ts, hyprland-keys.ts and shared/services/power/buttons.ts
ags_keys = {
	-- For the lid and the power button, which are set on the Power page and aren't in the list
	bind = raw_bind,
	-- A shortcut of the shell. It wins over the one in the config, which comes back with free().
	own = function(keys, action, opts)
		local id = canonical(keys)
		drop(own[id])
		pcall(raw_unbind, keys)
		own[id] = raw_bind(keys, action, opts)
		for _, entry in ipairs(list) do
			if canonical(entry.now) == id then
				entry.bind, entry.taken = nil, true
			end
		end
	end,
	free = function(keys)
		local id = canonical(keys)
		drop(own[id])
		own[id] = nil
		for _, entry in ipairs(list) do
			if entry.taken and canonical(entry.now) == id then
				apply(entry)
			end
		end
	end,
	-- keys: nil for the ones in the config, "" to switch it off
	change = function(id, keys)
		for _, entry in ipairs(list) do
			if entry.id == id then
				entry.now = keys or entry.keys
				apply(entry)
			end
		end
	end,
	save = function(path)
		local rows = {}
		local function add(entry)
			local from = made[entry.action] or { name = "function", args = {} }
			local label = type(entry.opts) == "table" and (entry.opts.description or entry.opts.desc)
			rows[#rows + 1] = encode({
				id = entry.id,
				keys = entry.keys,
				now = entry.now,
				taken = entry.taken,
				name = from.name,
				arg = from.args[1] == nil and "" or from.args[1],
				file = entry.place.source:gsub("^@", ""),
				line = entry.place.currentline,
				label = type(label) == "string" and label or nil,
				code = type(entry.action) == "function" and code_of(entry.action) or nil,
				submap = entry.submap,
			}, 0)
		end
		for _, entry in ipairs(list) do
			add(entry)
		end
		for _, entry in ipairs(inner) do
			add(entry)
		end
		local names = {}
		for name in pairs(files) do
			names[#names + 1] = encode(name, 0)
		end
		local file = io.open(path, "w")
		if file then
			file:write('{"keys":[' .. table.concat(rows, ",") .. '],"files":[' .. table.concat(names, ",") .. "]}")
			file:close()
		end
	end,
}
