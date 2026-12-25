-- AGS shell integration: media keys, layer rules and autostart helpers.
-- Link it to ~/.config/hypr/ags/shell.lua and add `require("ags.shell")` to the end of hyprland.lua.
-- All other shortcuts are set in the Customize window, which writes them to ~/.config/ags-shell.

local config = os.getenv("XDG_CONFIG_HOME") or os.getenv("HOME") .. "/.config"

-- Sound when changing the volume, if there is a drop.wav next to hyprland.lua
local drop = ""
local wav = config .. "/hypr/drop.wav"
local sound = io.open(wav)
if sound then
	sound:close()
	drop = "; paplay " .. wav .. " || pw-play " .. wav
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

-- Written by the shell: border colors and shortcuts
pcall(dofile, config .. "/ags-shell/hyprland/colors.lua")
pcall(dofile, config .. "/ags-shell/hyprland/binds.lua")

--------------------
---- MEDIA KEYS ----
--------------------

rebind("XF86AudioRaiseVolume", volume("+"), { locked = true, repeating = true })
rebind("XF86AudioLowerVolume", volume("-"), { locked = true, repeating = true })
rebind(
	"XF86AudioMute",
	hl.dsp.exec_cmd("wpctl set-mute @DEFAULT_AUDIO_SINK@ toggle || pactl set-sink-mute @DEFAULT_SINK@ toggle"),
	{ locked = true }
)
rebind(
	"XF86AudioMicMute",
	hl.dsp.exec_cmd("wpctl set-mute @DEFAULT_AUDIO_SOURCE@ toggle || pactl set-source-mute @DEFAULT_SOURCE@ toggle"),
	{ locked = true }
)
rebind("XF86MonBrightnessUp", brightness("up", "5%+"), { locked = true, repeating = true })
rebind("XF86MonBrightnessDown", brightness("down", "5%-"), { locked = true, repeating = true })

---------------------
---- LAYER RULES ----
---------------------

-- Popups animate themselves (GTK revealers); skip Hyprland's layer fade.
hl.layer_rule({
	name = "ags-popups-no-anim",
	match = { namespace = "^ags-popup-.*" },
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
