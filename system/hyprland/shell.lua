-- AGS shell integration: shortcuts, layer rules and autostart helpers.
-- Link it to ~/.config/hypr/ags/shell.lua and add `require("ags.shell")` to the end of hyprland.lua.
-- All shortcuts are set in the Customize window, which compiles them to ~/.cache/ags-shell/hyprland.lua.

local config = os.getenv("XDG_CONFIG_HOME") or os.getenv("HOME") .. "/.config"

-- Sound when changing the volume, if there is a drop.wav next to hyprland.lua
local drop = ""
local wav = config .. "/hypr/drop.wav"
local sound = io.open(wav)
if sound then
	sound:close()
	local file = "'" .. wav:gsub("'", "'\\''") .. "'"
	drop = "; paplay " .. file .. " || pw-play " .. file
end

-- wpctl comes with PipeWire, pactl also works with PulseAudio
local function volume(change)
	return hl.dsp.exec_cmd("wpctl set-volume -l 1.0 @DEFAULT_AUDIO_SINK@ 5%" .. change .. " || pactl set-sink-volume @DEFAULT_SINK@ " .. change .. "5%" .. drop)
end

local function rebind(keys, action, opts)
	pcall(hl.unbind, keys)
	hl.bind(keys, action, opts)
end

-- Falls back to brightnessctl while the shell isn't running
local function brightness(direction, step)
	return hl.dsp.exec_cmd("ags request brightness " .. direction .. " || brightnessctl -q set " .. step .. " || light " .. (direction == "up" and "-A" or "-U") .. " 5")
end

-- Volume and brightness, which also work on the lock screen and without the shell
local LEVELS = {
	["volume up"] = { volume("+"), { locked = true, repeating = true } },
	["volume down"] = { volume("-"), { locked = true, repeating = true } },
	["volume mute"] = {
		hl.dsp.exec_cmd("wpctl set-mute @DEFAULT_AUDIO_SINK@ toggle || pactl set-sink-mute @DEFAULT_SINK@ toggle"),
		{ locked = true },
	},
	["mic mute"] = {
		hl.dsp.exec_cmd("wpctl set-mute @DEFAULT_AUDIO_SOURCE@ toggle || pactl set-source-mute @DEFAULT_SOURCE@ toggle"),
		{ locked = true },
	},
	["brightness up"] = { brightness("up", "5%+"), { locked = true, repeating = true } },
	["brightness down"] = { brightness("down", "5%-"), { locked = true, repeating = true } },
}

-- Also used by hyprland-file.ts, for changes while Hyprland runs
function ags_level(name)
	return table.unpack(LEVELS[name] or {})
end

hl.config({
	misc = {
		allow_session_lock_restore = true,
		-- A way back when the screen was turned off
		key_press_enables_dpms = true,
		mouse_move_enables_dpms = true,
	},
})

hl.on("hyprland.start", function()
	hl.exec_cmd("wl-paste --type text --watch cliphist store")
	hl.exec_cmd("wl-paste --type image --watch cliphist store")
end)

------------------------------
---- COLORS AND SHORTCUTS ----
------------------------------

-- What the shell compiled from your settings. It is only data: with an empty environment there is nothing it could
-- call. Same in before.lua, because each works without the other.
local function read_compiled()
	local cache = os.getenv("XDG_CACHE_HOME") or os.getenv("HOME") .. "/.cache"
	local ok, data = pcall(loadfile(cache .. "/ags-shell/hyprland.lua", "t", {}) or error)
	return ok and type(data) == "table" and data or {}
end

local compiled = read_compiled()

local function color(name, alpha)
	local hex = compiled.colors[name]
	assert(type(hex) == "string" and hex:match("^%x%x%x%x%x%x$"), "not a color")
	return "rgba(" .. hex .. alpha .. ")"
end

-- Same as in shared/services/look/app-colors.ts
pcall(function()
	hl.config({
		general = {
			col = {
				active_border = { colors = { color("primary", "ee"), color("tertiary", "ee") }, angle = 45 },
				inactive_border = color("outline_variant", "aa"),
			},
		},
		decoration = { shadow = { color = color("shadow", "aa") } },
	})
end)

-- What a shortcut can do, same as in shared/services/desktop/shortcuts/hyprland-file.ts
local KINDS = {
	request = function(name)
		assert(name:match("^[%l -]+$"), "not a request")
		return hl.dsp.exec_cmd("ags request " .. name)
	end,
	run = function(command)
		return hl.dsp.exec_cmd(command)
	end,
	go = function(workspace)
		return hl.dsp.focus({ workspace = workspace })
	end,
	magic = function(name)
		return hl.dsp.workspace.toggle_special(name)
	end,
	move = function(workspace)
		return hl.dsp.window.move({ workspace = workspace })
	end,
	level = ags_level,
}

-- Same in shared/services/desktop/shortcuts/hyprland-file.ts: these also work on the lock screen, whatever command is on them.
local LOCKED = {}
for name in ("RaiseVolume LowerVolume Mute MicMute Play Pause Stop Next Prev"):gmatch("%a+") do
	LOCKED["xf86audio" .. name:lower()] = { locked = true, repeating = name:match("Volume$") ~= nil }
end
LOCKED.xf86monbrightnessup = { locked = true, repeating = true }
LOCKED.xf86monbrightnessdown = LOCKED.xf86monbrightnessup

for _, bind in ipairs(type(compiled.binds) == "table" and compiled.binds or {}) do
	pcall(function()
		local keys, kind, arg = bind[1], bind[2], bind[3]
		assert(type(keys) == "string" and (type(arg) == "string" or math.type(arg) == "integer"))
		local action, opts = KINDS[kind](arg)
		assert(action, "does nothing")
		opts = opts or kind == "run" and LOCKED[keys:lower()] or nil
		if ags_keys then
			ags_keys.own(keys, action, opts)
		else
			rebind(keys, action, opts)
		end
	end)
end

---------------------
---- LAYER RULES ----
---------------------

-- Popups animate themselves (GTK revealers); skip Hyprland's layer fade.
hl.layer_rule({
	name = "ags-popups-no-anim",
	match = { namespace = "^ags-popup-.*" },
	no_anim = true,
})

-- The buttons on the lock screen. Nothing else of the shell may be above it. 2 = can also be clicked.
hl.layer_rule({
	name = "ags-lock",
	match = { namespace = "^ags-lock$" },
	above_lock = 2,
	no_anim = true,
})

-- Blur only behind solid surfaces (bar, cards, OSD), not the transparent backdrop.
hl.layer_rule({
	name = "ags-blur",
	match = { namespace = "^ags-(bar|osd|notifications|popup-(sidebar|media|overview|wallpaper|settings|shortcuts))$" },
	blur = true,
	ignore_alpha = 0.5,
})

-- The session screen blurs and dims the whole desktop.
hl.layer_rule({
	name = "ags-session-blur",
	match = { namespace = "^ags-popup-session$" },
	blur = true,
	ignore_alpha = 0.2,
})
