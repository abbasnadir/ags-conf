# The real hyprlock, which locks the Hyprland of the fake PC. And what the installer of the login screen needs.
rm /tmp/programs/hyprlock /tmp/programs/sudo
cat >/tmp/programs/hyprlock <<'C'
#!/bin/sh
echo "hyprlock $*" >>/tmp/calls.log
[ ! -e /tmp/hyprlock-fails ] || exit 1
exec /usr/bin/hyprlock "$@"
C
printf '#!/bin/sh\nexec "$@"\n' >/tmp/programs/sudo
# Something that runs and has this name is all that the installer looks at.
cp /usr/bin/sleep /tmp/programs/greetd
chmod +x /tmp/programs/hyprlock /tmp/programs/sudo
mkdir -p /tmp/login/etc/greetd /var/lib
printf '[terminal]\nvt = 1\n\n[default_session]\ncommand = "agreety --cmd /bin/sh" # the usual\nuser = "%s"\n' "$(id -un)" >/tmp/login/etc/greetd/config.toml
. /src/tests/pc/areas/desktops.sh
