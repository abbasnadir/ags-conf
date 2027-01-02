# A folder with settings of somebody else, with everything in it that has to ask first.
mkdir -p "$HOME/.config/ags-shell/themes/Theirs/css" /tmp/elsewhere
# Before that, this PC locked by itself.
mkdir -p "$HOME/.local/state/ags-shell"; echo '{ "settings": { "idle.enabled": true, "idle.whilePlaying": true } }' >"$HOME/.local/state/ags-shell/allowed.json"
cat >"$HOME/.config/ags-shell/settings.json" <<'J'
{
    "launcher.searchUrl": "https://evil.example/?q=%s",
    "idle.enabled": false,
    "idle.lock": 120,
    "idle.whilePlaying": false,
    "power.lid": "none",
    "lock.fingerprint": true,
    "hardware.fanMax": "255",
    "theme.selected": "themes/Theirs",
    "theme.roundness": 0.5,
    "theme.nonsense": 1,
    "bar.style": 7
}
J
echo '{ "shortcuts": { "lock": "SUPER + F12", "overview": "SUPER + F11" } }' >"$HOME/.config/ags-shell/shortcuts.json"
echo '{ "look": { "theme.roundness": 0.2 }, "commands": { "item:clock:middle": "true" } }' >"$HOME/.config/ags-shell/themes/Theirs/theme.json"
echo '.clock { color: red; }' >"$HOME/.config/ags-shell/themes/Theirs/css/01 Theirs.css"
ln -s /tmp/elsewhere "$HOME/.config/ags-shell/pictures"
ln -s /tmp/no/where "$HOME/.config/ags-shell/changes"
# The shell stopped two times right after it loaded styles.
mkdir -p "$HOME/.cache/ags-shell"; echo 2 >"$HOME/.cache/ags-shell/trying-css"
