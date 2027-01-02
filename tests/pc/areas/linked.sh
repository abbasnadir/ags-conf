# Somebody who keeps the settings in a folder of their own, and links to them.
mkdir -p "$HOME/.config/ags-shell" "$HOME/dotfiles"
echo '{ "bar.height": 60, "launcher.searchUrl": "https://other.example/?q=%s", "theme.barOpacity": "high" }' >"$HOME/dotfiles/settings.json"
ln -s "$HOME/dotfiles/settings.json" "$HOME/.config/ags-shell/settings.json"
