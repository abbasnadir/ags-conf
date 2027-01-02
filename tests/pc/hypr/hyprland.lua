-- The config of the fake PC, with a shortcut of every kind
pcall(require, "ags.before")
hl.config({ misc = { disable_hyprland_logo = true } })
hl.monitor({ output = "", mode = "1920x1080", position = "0x0", scale = 1 })

local function takeScreenshot()
	hl.exec_cmd("grim")
end
hl.bind("SUPER + Q", hl.dsp.window.close())
hl.bind("SUPER + T", hl.dsp.exec_cmd("kitty"))
hl.bind("SUPER + B", hl.dsp.exec_cmd("firefox --new-window"), { description = "Browser" })
hl.bind("SUPER + O", hl.dsp.exec_cmd("env A=1 /usr/bin/systemctl suspend"))
hl.bind("SUPER + X", hl.dsp.exec_cmd("hyprlock"))
hl.bind("SUPER + P", takeScreenshot)
hl.bind("SUPER + U", function() hl.exec_cmd("foot") end)
hl.bind("SUPER + left", hl.dsp.focus({ direction = "l" }))
hl.bind("SUPER + SHIFT + left", hl.dsp.window.move({ direction = "l" }))
hl.bind("SUPER + mouse_down", hl.dsp.focus({ workspace = "e+1" }))
hl.bind("SUPER + S", hl.dsp.workspace.toggle_special("magic"))
hl.bind("SUPER + M", hl.dsp.focus({ workspace = "name:mail" }))
for i = 1, 3 do
	hl.bind("SUPER + " .. i, hl.dsp.focus({ workspace = i }))
	hl.bind("SUPER + SHIFT + " .. i, hl.dsp.window.move({ workspace = i }))
end
hl.bind("SUPER + G", hl.dsp.exec_cmd("first"))
hl.bind("SUPER + G", hl.dsp.exec_cmd("second"))
-- The same keys as the launcher and the sidebar of the shell
hl.bind("SUPER + R", hl.dsp.exec_cmd("wofi"))
hl.bind("XF86AudioPlay", hl.dsp.exec_cmd("playerctl play-pause"), { locked = true })
hl.bind("SUPER + D", hl.dsp.submap("moving"))
hl.define_submap("moving", function()
	hl.bind("Escape", hl.dsp.submap("reset"))
end)
require("ags.shell")
