# Makes Hyprland load and start the shell. Used by install.sh.

hypr="${XDG_CONFIG_HOME:-$HOME/.config}/hypr"
config=$hypr/hyprland.lua

# All lines of the config that aren't comments
config_lines() {
    find -L "$hypr" -name '*.lua' -type f ! -path "$hypr/ags/*" -exec cat {} + 2>/dev/null | grep -v '^[[:space:]]*--'
}

# Whether one of them has this
in_config() { config_lines | grep -E "$1" >/dev/null; }

# Whether Hyprland already starts the shell from this folder
starts_from_here() {
    in_config "$(printf '%s' "${shell#"$HOME"}/system/run.sh" | sed 's/[][\\.*^$+?(){}|]/\\&/g')"
}

# Whether it starts the shell from a folder that is gone. Only the end of a path that is put together says nothing.
starts_from_nowhere() {
    config_lines | grep -o "[^\"'~]*/system/run\.sh" | sed 's/^[^/]*//' | {
        gone=1
        while read -r path; do
            for path in "$path" "${path##* }"; do
                if [ "$path" = /system/run.sh ] || [ -e "$path" ] || [ -e "$HOME$path" ]; then exit 1; fi
            done
            gone=0
        done
        exit "$gone"
    }
}

config_is_ready() {
    [ "$(readlink -f "$hypr/ags/before.lua")" = "$shell/system/hyprland/before.lua" ] &&
        [ "$(readlink -f "$hypr/ags/shell.lua")" = "$shell/system/hyprland/shell.lua" ] &&
        in_config 'ags\.before' && in_config 'ags\.shell' && in_config 'system/run\.sh' && ! starts_from_nowhere
}

first_lines() {
    in_config 'ags\.before' || printf '%s\n' '-- Lets the AGS shell list and change the shortcuts below' 'pcall(require, "ags.before")' ''
}

last_lines() {
    in_config 'ags\.shell' || printf '%s\n' '' '-- AGS shell' 'require("ags.shell")'
    in_config 'system/run\.sh' && return
    case "$shell" in
        "$HOME"/*) path="\"'\" .. os.getenv(\"HOME\") .. \"${shell#"$HOME"}/system/run.sh'\"" ;;
        *) path="\"'$shell/system/run.sh'\"" ;;
    esac
    printf '%s\n' "hl.on(\"hyprland.start\", function() hl.exec_cmd($path) end)"
}

# What Hyprland says is wrong with the config, or nothing. It needs a folder that only a login makes.
config_mistakes() {
    XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-$work}" Hyprland --verify-config -c "$config" 2>&1 |
        sed '1,/parsing result/d' | grep -vE '^(config ok)?$' | head -5
}

link_files() {
    mkdir -p "$hypr/ags" || return 1
    for file in before shell; do
        link=$hypr/ags/$file.lua
        [ ! -e "$link" ] || [ -L "$link" ] || mv "$link" "$link.before-ags"
        ln -sfn "$shell/system/hyprland/$file.lua" "$link" || return 1
    done
}

# A config to start with is the example of Hyprland, with a terminal that is installed.
new_config() {
    for example in /usr/share/hypr/hyprland.lua /usr/local/share/hypr/hyprland.lua; do
        [ -f "$example" ] || continue
        sed "s/^local terminal .*/local terminal    = \"$(first_terminal)\"/" "$example" >"$config"
        return
    done
    : >"$config"
}

first_terminal() {
    for terminal in kitty foot alacritty ghostty wezterm konsole; do
        ! command -v "$terminal" >/dev/null || break
    done
    echo "$terminal"
}

# Puts the lines into the config, unless Hyprland finds a mistake in it before or after that.
set_up_config() {
    link_files || return 1
    [ -e "$config" ] || new_config
    if [ ! -w "$config" ]; then
        echo "$config can't be changed from here. Add this as its first lines:"
        first_lines
        echo "And this at its end:"
        last_lines
        return 1
    fi
    mistakes=$(config_mistakes)
    if [ -n "$mistakes" ]; then
        say "It has a mistake already, so it stays as it is. Correct this and run install.sh again:" "$mistakes"
        return 1
    fi
    backup=$config.before-ags
    [ ! -e "$backup" ] || backup=$backup-$(date +%s)
    cp "$config" "$backup" && { first_lines && cat "$backup" && last_lines; } >"$work/hyprland.lua" || return 1
    # Not moved there, because it can be a link to somebody's dotfiles.
    cat "$work/hyprland.lua" >"$config" || {
        cat "$backup" >"$config"
        say "$config could not be written. It was copied to $backup before."
        return 1
    }
    mistakes=$(config_mistakes)
    if [ -n "$mistakes" ]; then
        cat "$backup" >"$config"
        say "With the new lines, Hyprland finds this mistake in $config, so it is as before:" "$mistakes"
        return 1
    fi
    echo "Your config from before is in $backup."
}

# Programs in the config that do the same as the shell
doubled() {
    for program in waybar hyprpanel eww dunst mako swaync hypridle swayidle hyprsunset wlsunset gammastep swayosd-server cliphist; do
        ! in_config "exec.*\\b$program\\b" || printf ' %s' "$program"
    done
}
