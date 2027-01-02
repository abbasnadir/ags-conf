# Files that somebody has damaged, with and without a version from before, and values that don't fit anymore.
config=$HOME/.config/ags-shell state=$HOME/.local/state/ags-shell
mkdir -p "$config" "$state"
echo '{ "bar.height": 61, oops' >"$config/settings.json"
echo '{ "bar.height": 60, "theme.barOpacity": "high", "bar.style": 7 }' >"$config/settings.json.bak"
echo '{ "shortcuts": 5, "workspaces.keys": "x", "shortcuts.hyprlandFirst": ["SUPER + A"] }' >"$state/shortcuts.json"
echo 'nothing of this is JSON' >"$state/ai.json"
echo '[{]' >"$state/tasks.json"
echo '[{ "id": "a", "text": "Water the plants", "done": false }]' >"$state/tasks.json.bak"
