# A PC whose fans may only be read, and with a screen on each of two graphics chips and one below the keyboard.
rm -rf /sys/class/backlight/* /sys/class/hwmon/*
backlight() { mkdir -p "/sys/class/backlight/$1/device"; echo 5 >"/sys/class/backlight/$1/brightness"; echo 10 >"/sys/class/backlight/$1/max_brightness"; echo "$2" >"/sys/class/backlight/$1/type"; [ -z "$3" ] || echo "$3" >"/sys/class/backlight/$1/device/enabled"; }
backlight asus_screenpad firmware ""
backlight card0 raw disabled
backlight card1 raw enabled
mkdir -p /sys/class/hwmon/hwmon{0,1}
echo acpitz >/sys/class/hwmon/hwmon0/name; echo 41000 >/sys/class/hwmon/hwmon0/temp1_input
echo board >/sys/class/hwmon/hwmon1/name; echo 2 >/sys/class/hwmon/hwmon1/pwm1_enable; chmod 444 /sys/class/hwmon/hwmon1/pwm1_enable
# The other program that waits until nobody uses the PC
printf '#!/bin/sh\necho "swayidle $*" >>/tmp/calls.log\nexec sleep 1000\n' >/tmp/programs/swayidle; chmod +x /tmp/programs/swayidle
