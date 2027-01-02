#!/bin/bash
# Tests the whole shell in a fake PC, which can't reach the real one: own home folder, programs, hardware, buses and no internet.
# Needs Hyprland, bubblewrap, cpio, lua, node and python with dbus. See docs/testing.md.
#   tests/run.sh            all tests
#   tests/run.sh themes     only the areas whose name has "themes" in it, see areas/
set -e
repo=$(dirname "$(dirname "$(readlink -f "$0")")")
work=${TMPDIR:-/tmp}/ags-shell-tests
runtime=${XDG_RUNTIME_DIR:?} parent=$WAYLAND_DISPLAY
tools=${XDG_CACHE_HOME:-$HOME/.cache}/ags-shell-tests

[ -n "$HYPRLAND_INSTANCE_SIGNATURE" ] || { echo "Start this inside Hyprland"; exit 1; }
mkdir -p "$tools"
[ -d "$tools/venv" ] || { python3 -m venv --system-site-packages "$tools/venv" && "$tools/venv/bin/pip" install -q python-dbusmock==0.39.0; }
[ -d "$tools/node_modules/typescript" ] || npm install --silent --prefix "$tools" typescript@5

rm -rf "$work"; mkdir -p "$work/src" "$work/out"
(cd "$repo" && { git ls-files; git ls-files --others --exclude-standard; } | sort -u | while read -r f; do [ ! -e "$f" ] || echo "$f"; done | cpio -pdm --quiet "$work/src")
for name in node_modules @girs; do [ ! -e "$repo/$name" ] || ln -s "$(readlink -f "$repo/$name")" "$work/src/$name"; done
# The installer of the login screen changes files of the system. In the fake PC they are in another place.
sed -i 's|=/usr/local/share/|=/tmp/login/share/|; s|=/etc/|=/tmp/login/etc/|' "$work/src/system/login/setup.sh"
node "$work/src/tests/instrument.mjs" "$work/src" "$tools/node_modules"

{
    echo 'import "./app"'
    for area in "$work"/src/tests/areas/*.ts*; do echo "import \"./tests/areas/$(basename "${area%.*}")\""; done
    echo 'import { start } from "./tests/lib"'
    echo "start()"
} >"$work/src/start-tests.ts"
# The login screen is a program of its own, so it writes down itself what it used.
echo 'setInterval(() => writeText("/out/ran-login.json", JSON.stringify([...((globalThis as any).__ran ?? [])])), 100)' >>"$work/src/login.tsx"
echo 'import { writeText } from "./shared/lib/util"' >>"$work/src/login.tsx"
(cd "$work/src" && ags bundle start-tests.ts "$work/shell" --root . --gtk 4 && ags bundle login.tsx "$work/login" --root . --gtk 4)

# Every area runs in a fake PC of its own, some of them at the same time.
run_area() {
    area=$1 pc=$work/pcs/$1 out=$work/out/$1
    mkdir -p "$out" "$pc"

    # Hardware that the shell reads from files
    sys=$pc/sys; mkdir -p "$sys"/{backlight/fake_backlight,hwmon/hwmon0,hwmon/hwmon1}
    echo 50 >"$sys/backlight/fake_backlight/brightness"; echo 100 >"$sys/backlight/fake_backlight/max_brightness"; echo 50 >"$sys/backlight/fake_backlight/actual_brightness"; echo firmware >"$sys/backlight/fake_backlight/type"
    echo coretemp >"$sys/hwmon/hwmon0/name"; echo "Package id 0" >"$sys/hwmon/hwmon0/temp1_label"; echo 54000 >"$sys/hwmon/hwmon0/temp1_input"
    echo fakefans >"$sys/hwmon/hwmon1/name"; for n in 1 2; do echo $((n * 1000)) >"$sys/hwmon/hwmon1/fan${n}_input"; echo 2 >"$sys/hwmon/hwmon1/pwm${n}_enable"; echo 120 >"$sys/hwmon/hwmon1/pwm$n"; done

    # Desktops that are installed here would be on the login screen.
    hide=; for dir in /usr{/local,}/share/{wayland-sessions,xsessions}; do [ ! -d $dir ] || hide="$hide --tmpfs $dir"; done

    cat >"$pc/start.sh" <<C
#!/bin/sh
exec env -i PATH=/usr/local/bin:/usr/bin:/bin LANG=en_US.UTF-8 TERM=xterm bwrap --unshare-pid --unshare-net --unshare-ipc --die-with-parent \\
    --ro-bind /usr /usr $hide --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib /lib64 --symlink usr/bin /sbin --ro-bind /etc /etc \\
    --proc /proc --dev /dev --dev-bind /dev/dri /dev/dri --ro-bind /sys /sys --bind $sys/backlight /sys/class/backlight --bind $sys/hwmon /sys/class/hwmon \\
    --tmpfs /tmp --tmpfs /run --tmpfs /home --tmpfs /var --size 20000000 --tmpfs /small --dir /run/parent --ro-bind $runtime/$parent /run/parent/wayland --bind $out /out \\
    --ro-bind $work/src /src --ro-bind $work/src $work/src --ro-bind $(readlink -f "$repo/node_modules") $(readlink -f "$repo/node_modules") --ro-bind $tools/venv /venv --ro-bind $work/shell /shell --ro-bind $work/login /login-program \\
    --setenv HOME /home/tester --setenv USER tester --setenv XDG_RUNTIME_DIR /run/user/1000 --setenv GSETTINGS_BACKEND keyfile \\
    --setenv XDG_CURRENT_DESKTOP Hyprland --setenv LANG en_US.UTF-8 --setenv TEST_AREA $area \\
    /bin/bash /src/tests/pc/start.sh /bin/bash /src/tests/pc/session.sh >$out/start.log 2>&1
C
    chmod +x "$pc/start.sh"
    hyprctl dispatch "hl.dsp.exec_cmd(\"$pc/start.sh\", { workspace = \"special:ags-shell-tests silent\" })" >/dev/null
    for _ in $(seq "${TEST_TIMEOUT:-600}"); do [ -e "$out/done" ] && break; sleep 1; done
    [ -e "$out/done" ] || echo "(took too long)" >>"$out/shell.log"
    pkill -f "bwrap.*--bind $out /out" || true
}

for file in "$work"/src/tests/areas/*.ts; do
    name=$(basename "${file%.*}")
    # The one with this name, or else all with that in their name
    if [ -e "$work/src/tests/areas/$1.ts" ]; then [ "$name" = "$1" ] || continue; else [[ $name == *"$1"* ]] || continue; fi
    while [ "$(jobs -rp | wc -l)" -ge "${TEST_PCS:-4}" ]; do wait -n; done
    run_area "$name" &
done
wait
node "$repo/tests/report.mjs" "$work/src/functions.json" "$work/out"
