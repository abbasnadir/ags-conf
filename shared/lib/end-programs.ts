import { sh } from "./util"

const END = `for p in $(pgrep -x -u "$UID" "$0"); do
    other=$(tr '\\0' '\\n' 2>/dev/null </proc/$p/environ | sed -n 's/^HYPRLAND_INSTANCE_SIGNATURE=//p')
    [ -n "$other" ] && [ "$other" != "$HYPRLAND_INSTANCE_SIGNATURE" ] || kill "$p"
done
true`

/** Ends all programs with these names, except those of another Hyprland that you are logged in to as well. */
export const endPrograms = (names: string[]) => sh(["bash", "-c", END, names.join("|")])
