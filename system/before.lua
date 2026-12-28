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

local in_submap = false
hl.define_submap = function(name, ...)
	local args = { ... }
	for i, arg in ipairs(args) do
		if type(arg) == "function" then
			args[i] = function(...)
				in_submap = true
				local fine, err = pcall(arg, ...)
				in_submap = false
				if not fine then
					error(err, 0)
				end
			end
		end
	end
	return raw_submap(name, table.unpack(args))
end

hl.bind = function(keys, action, opts)
	if in_submap or type(keys) ~= "string" then
		return raw_bind(keys, action, opts)
	end
	local id, count = canonical(keys), 1
	for _, entry in ipairs(list) do
		if canonical(entry.keys) == canonical(keys) then
			count = count + 1
		end
	end
	if count > 1 then
		id = id .. " #" .. count
	end
	local place = debug and debug.getinfo(2, "Sl") or { source = "", currentline = 0 }
	if action == nil then
		-- Deleted or replaced in the Customize window, so it doesn't matter that its command is missing.
		if changes[id] == "" or replaced[canonical(changes[id] or keys)] then
			return nil
		end
		return place.currentline > 0 and call_from(place, raw_bind, keys, action, opts) or nil
	end
	local entry = { id = id, keys = keys, now = changes[id] or keys, action = action, opts = opts, place = place }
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
	elseif type(value) == "number" or type(value) == "boolean" then
		return tostring(value)
	end
	return '"' .. tostring(value):gsub('[%c"\\]', function(c)
		return string.format("\\u%04x", c:byte())
	end) .. '"'
end

-- Used by shared/services/desktop/shortcuts.ts and hyprland-keys.ts
ags_keys = {
	-- A shortcut of the shell. It wins over the one in the config, which comes back with free().
	own = function(keys, action)
		local id = canonical(keys)
		drop(own[id])
		pcall(raw_unbind, keys)
		own[id] = raw_bind(keys, action)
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
		for _, entry in ipairs(list) do
			local from = made[entry.action] or { name = "function", args = {} }
			rows[#rows + 1] = encode({
				id = entry.id,
				keys = entry.keys,
				now = entry.now,
				taken = entry.taken,
				name = from.name,
				arg = from.args[1] == nil and "" or from.args[1],
				file = entry.place.source:gsub("^@", ""),
				line = entry.place.currentline,
			}, 0)
		end
		local file = io.open(path, "w")
		if file then
			file:write("[" .. table.concat(rows, ",") .. "]")
			file:close()
		end
	end,
}
