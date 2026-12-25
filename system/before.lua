-- Lets the Customize window list and change the shortcuts in hyprland.lua.
-- Link it to ~/.config/hypr/ags/before.lua and make this the first line of hyprland.lua:
--   pcall(require, "ags.before")
-- Shortcuts keep working without the shell. Changed ones are read from ~/.config/ags-shell/hyprland.

local raw_bind, raw_unbind, raw_submap = hl.bind, hl.unbind, hl.define_submap

local ok, changes = pcall(dofile, (os.getenv("XDG_CONFIG_HOME") or os.getenv("HOME") .. "/.config") .. "/ags-shell/hyprland/changes.lua")
if not ok or type(changes) ~= "table" then
	changes = {}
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

-- What each dispatcher was made from, to describe the shortcuts
local made = setmetatable({}, { __mode = "k" })

local function watch(namespace, path)
	for name, value in pairs(namespace) do
		if type(value) == "function" then
			namespace[name] = function(...)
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

-- Shortcuts of the config, in order: id, keys (as written), now ("" = off), taken (by the shell)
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
	local entry = { id = id, keys = keys, now = changes[id] or keys, action = action, opts = opts }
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
			}, 0)
		end
		local file = io.open(path, "w")
		if file then
			file:write("[" .. table.concat(rows, ",") .. "]")
			file:close()
		end
	end,
}
