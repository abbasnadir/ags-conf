# A copy of the shell whose installer changes files in /tmp/pc instead of those of the system, and writes down which of its
# functions ran. Every package manager is the same program, see tests/pc/programs/packages.
pc=/tmp/pc
mkdir -p $pc/{etc,home,basic} /run/systemd/system $pc/etc/{yum.repos.d,xbps.d,udev/rules.d,portage/package.accept_keywords,portage/package.use,sv/NetworkManager,ld.so.conf.d} /var/service
cp -r /src $pc/shell 2>/dev/null
cd $pc/shell
for file in install.sh system/install/*.sh system/login/setup.sh system/run.sh; do
    sed -i "s|/tmp/login/etc/|/etc/|g; s|/etc/|$pc/etc/|g; s|/usr/local|$pc/usr/local|g; s|/proc/sys/kernel|$pc/kernel|g; s|^answers=/dev/tty|answers=\${ANSWERS:-/dev/tty}|
        s#^\([a-z_]*\)() {#&$([ $file = system/login/setup.sh ] && echo " :" || echo " echo \1 >>$pc/ran-functions")\; #" $file
done
cd /
for name in sudo pacman dnf zypper apt-get apt-cache xbps-install xbps-query xbps-uhelper apk emerge portageq emerge-webrsync eselect emaint git paru rc-update rc-service curl meson ldconfig; do
    ln -s /src/tests/pc/programs/packages "$pc/basic/$name"
done
cp -r $pc/basic $pc/more
# No font is installed there.
printf '#!/bin/sh\n' >$pc/basic/fc-list; chmod +x $pc/basic/fc-list
for name in bash sh env sed awk grep find sort head tail cut tr cat ls cp mv rm rmdir mkdir ln chmod chown touch stat date id uname sleep seq wc dirname basename readlink \
    mktemp tee xargs sha256sum paste fold fc-cache tar gzip install pgrep setsid uname cpio; do
    [ -e "$pc/basic/$name" ] || ln -s "/usr/bin/$name" "$pc/basic/"
done
