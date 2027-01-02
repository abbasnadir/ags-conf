# The themes are on another disk, which has no trash and only room for 20 MB. Nobody allowed that link yet.
mkdir -p "$HOME/.config/ags-shell" /small/themes /small/changes
ln -s /small/themes "$HOME/.config/ags-shell/themes"
ln -s /small/changes "$HOME/.config/ags-shell/changes"
