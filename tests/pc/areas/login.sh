# A greetd that says who may log in, two users, and the finished program of the login screen.
. /src/tests/pc/areas/desktops.sh
python3 /src/tests/pc/greetd.py >/tmp/greetd.log 2>&1 &
export GREETD_SOCK=/tmp/greetd.sock AGS_LOGIN_RUN=/tmp/login-run
mkdir -p "$AGS_LOGIN_RUN"
rm -f /tmp/programs/getent
printf 'root:x:0:0::/root:/bin/sh\nfirst:x:1000:1000:First User,,:/home/first:/bin/sh\nsecond:x:1001:1001::/home/second:/bin/sh\nservice:x:1002:1002::/:/usr/bin/nologin\n' >/tmp/users
printf '#!/bin/sh\ncat /tmp/users\n' >/tmp/programs/getent
# Starts an X server, which some desktops need
ln -s /src/tests/pc/programs/stub /tmp/programs/startx
chmod +x /tmp/programs/getent
echo '{ "user": "second", "desktops": { "second": "other" } }' >"$HOME/last.json"
