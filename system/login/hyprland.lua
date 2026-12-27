-- Hyprland for the login screen: nothing but a black background and the screen itself.
-- Keyboard and screens come from the user's own Hyprland. That file is only read as text, never run.

local input = {}
local file = io.open((os.getenv("XDG_CONFIG_HOME") or "") .. "/hyprland")

hl.monitor({ output = "", mode = "preferred", position = "auto", scale = "auto" })
if file then
	for line in file:lines() do
		local key, value = line:match("^(kb_%l+)=([%w_,:()+%-]*)$")
		if key then
			input[key] = value
		end
		local name, scale, transform = line:match("^monitor=([%w%-]+) ([%d.]+) (%d)$")
		if name then
			hl.monitor({ output = name, mode = "preferred", position = "auto", scale = tonumber(scale), transform = tonumber(transform) })
		end
	end
	file:close()
end

hl.config({
	input = input,
	animations = { enabled = false },
	misc = {
		disable_hyprland_logo = true,
		disable_splash_rendering = true,
		disable_watchdog_warning = true,
		background_color = "rgb(000000)",
		key_press_enables_dpms = true,
		mouse_move_enables_dpms = true,
	},
	ecosystem = { no_update_news = true, no_donation_nag = true },
})

hl.on("hyprland.start", function()
	hl.exec_cmd(os.getenv("AGS_LOGIN_DIR") .. "/login; hyprctl dispatch 'hl.dsp.exit()'")
end)
