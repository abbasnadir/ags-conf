# The same as for the lock screen, but the system doesn't know which login the shell belongs to.
. /src/tests/pc/areas/lock.sh
export TEST_NO_SESSION=1
# A lock screen of another program, and one that hangs without locking anything
mkdir -p /tmp/hanging; cp /usr/bin/hyprlock /tmp/other-lock; cp /usr/bin/sleep /tmp/hanging/hyprlock
# The last shell crashed while the screen was locked, and its lock screen with it.
touch "$XDG_RUNTIME_DIR/ags-shell.locked"
