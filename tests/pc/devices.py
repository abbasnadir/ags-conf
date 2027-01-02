# The hardware and system services of the fake PC, on its own system bus: Wi-Fi, Bluetooth, battery, power profiles, logind.
import os, subprocess, sys, time, uuid
import dbus, dbusmock

os.environ["DBUS_SYSTEM_BUS_ADDRESS"] = "unix:path=/run/dbus/system_bus_socket"
BUS = ["--system"]

def mock(template, **parameters):
    import json
    subprocess.Popen([sys.executable, "-m", "dbusmock", *BUS, "--template", template, "-p", json.dumps(parameters)])

def wait(name):
    bus = dbus.SystemBus()
    for _ in range(100):
        if bus.name_has_owner(name): return bus
        time.sleep(0.1)
    sys.exit(f"{name} didn't start")

# The template is for older programs, which changed connections in another way.
template = open(os.path.join(os.path.dirname(dbusmock.__file__), "templates/networkmanager.py")).read()
for old, new in [
    ('("Update", "a{sa{sv}}", "", "self.ConnectionUpdate(self, args[0])"),', '("Update", "a{sa{sv}}", "", "self.ConnectionUpdate(self, args[0])"),\n("Update2", "a{sa{sv}}ua{sv}", "a{sv}", "self.ConnectionUpdate(self, args[0]); ret = dbus.Dictionary({}, signature=\'sv\')"),'),
    ("    # Take care not to overwrite the secrets\n", "    self.settings = {}\n"),
]:
    assert old in template
    template = template.replace(old, new)
open("/tmp/networkmanager_new.py", "w").write(template)
mock("/tmp/networkmanager_new.py", Version="1.46.0", WirelessEnabled=True)
mock("bluez5")
mock("upower", DaemonVersion="1.90", OnBattery=True)
mock("upower_power_profiles_daemon", ActiveProfile="balanced")
mock("logind")

bus = wait("org.freedesktop.NetworkManager")
nm = dbus.Interface(bus.get_object("org.freedesktop.NetworkManager", "/org/freedesktop/NetworkManager"), dbusmock.MOCK_IFACE)
wifi = nm.AddWiFiDevice("wifi0", "wlan0", 100)
points = [("Home", 82, 0x100), ("Cafe <b>", 61, 0), ("Office", 40, 0x100), ("Weak", 12, 0x100), ("School", 55, 0x200)]
paths = [nm.AddAccessPoint(wifi, f"ap{i}", ssid, f"00:11:22:33:44:5{i}", 2, 2412, 54000, strength, security) for i, (ssid, strength, security) in enumerate(points)]
home = nm.AddWiFiConnection(wifi, "home", "Home", "wpa-psk")
active = nm.AddActiveConnection([wifi], home, paths[0], "active0", 2)
ip = "/org/freedesktop/NetworkManager/IP4Config/1"
nm.AddObject(ip, "org.freedesktop.NetworkManager.IP4Config", {
    "AddressData": dbus.Array([dbus.Dictionary({"address": "192.168.1.20", "prefix": dbus.UInt32(24)}, "sv")], "a{sv}"), "Gateway": "192.168.1.1",
    "NameserverData": dbus.Array([dbus.Dictionary({"address": "192.168.1.1"}, "sv")], "a{sv}"), "Nameservers": dbus.Array([dbus.UInt32(0x0101A8C0)], "u"),
}, dbus.Array([], "(ssss)"))
dbus.Interface(bus.get_object("org.freedesktop.NetworkManager", active), dbusmock.MOCK_IFACE).AddProperty("org.freedesktop.NetworkManager.Connection.Active", "Ip4Config", dbus.ObjectPath(ip))
card = dbus.Interface(bus.get_object("org.freedesktop.NetworkManager", wifi), dbusmock.MOCK_IFACE)
nm.AddProperty("org.freedesktop.NetworkManager", "PrimaryConnection", dbus.ObjectPath(active))
card.AddProperty("org.freedesktop.NetworkManager.Device.Wireless", "ActiveAccessPoint", dbus.ObjectPath(paths[0]))
card.AddMethod("org.freedesktop.NetworkManager.Device", "Disconnect", "", "", "")
nm.AddEthernetDevice("eth0", "eth0", 20)
settings = dbus.Interface(bus.get_object("org.freedesktop.NetworkManager", "/org/freedesktop/NetworkManager/Settings"), "org.freedesktop.NetworkManager.Settings")
def add(name, kind, **more):
    text = lambda values: dbus.Dictionary({k: dbus.Dictionary(v, "ss") if isinstance(v, dict) else v for k, v in values.items()}, "sv")
    settings.AddConnection(dbus.Dictionary({"connection": text({"id": name, "uuid": str(uuid.uuid5(uuid.NAMESPACE_DNS, name)), "type": kind}), **{k.replace("_", "-"): text(v) for k, v in more.items()}}, "sa{sv}"))
add("Cable", "802-3-ethernet", **{"802_3_ethernet": {}})
add("Office VPN", "vpn", vpn={"service-type": "org.freedesktop.NetworkManager.openvpn", "data": {"username": "ann"}})
add("University", "802-11-wireless", **{"802_11_wireless": {"ssid": dbus.ByteArray(b"University")}, "802_11_wireless_security": {"key-mgmt": "wpa-eap"}, "802_1x": {"eap": dbus.Array(["peap"], "s"), "identity": "ann", "domain-suffix-match": "radius.uni.edu"}})

bus = wait("org.bluez")
# A desktop PC has neither of them.
is_laptop = "TEST_DESKTOP_PC" not in os.environ
bluez = dbus.Interface(bus.get_object("org.bluez", "/org/bluez"), "org.bluez.Mock")
if is_laptop:
    bluez.AddAdapter("hci0", "fake")
    for address, alias in [("11:22:33:44:55:66", "Headphones"), ("11:22:33:44:55:77", "Mouse")]:
        bluez.AddDevice("hci0", address, alias)
    bluez.PairDevice("hci0", "11:22:33:44:55:66")

bus = wait("org.freedesktop.UPower")
upower = dbus.Interface(bus.get_object("org.freedesktop.UPower", "/org/freedesktop/UPower"), dbusmock.MOCK_IFACE)
if is_laptop: upower.AddDischargingBattery("BAT0", "Fake battery", 63.0, 7200)
# Type 2 is a battery, state 2 is discharging.
if is_laptop: upower.SetupDisplayDevice(2, 2, 63.0, 30.0, 48.0, 15.0, 7200, 0, True, "battery-good-symbolic", 1)
bus = wait("org.freedesktop.login1")
logind = bus.get_object("org.freedesktop.login1", "/org/freedesktop/login1")
session = dbus.Interface(logind, "org.freedesktop.DBus.Mock").AddSession("c1", "seat0", dbus.UInt32(os.getuid()), "tester", True)
mock_logind = dbus.Interface(logind, dbusmock.MOCK_IFACE)
# On some PCs the shell runs as a service, which belongs to no login.
no_session = "raise dbus.exceptions.DBusException('no session', name='org.freedesktop.login1.NoSessionForPID')"
mock_logind.AddMethod("org.freedesktop.login1.Manager", "GetSessionByPID", "u", "o", no_session if "TEST_NO_SESSION" in os.environ else f"ret = {str(session)!r}")
mock_logind.AddMethod("org.freedesktop.login1.Manager", "TerminateSession", "s", "", "open('/tmp/calls.log', 'a').write(f'logind end {args[0]}\\n')")
# Somebody else who is logged in, and a login manager that can show its own screen
dbus.Interface(logind, "org.freedesktop.DBus.Mock").AddSession("c2", "seat0", dbus.UInt32(1234), "guest", False)
note = "open('/tmp/calls.log', 'a').write('{} ' + ' '.join(map(str, args)) + '\\n')".format
mock_logind.AddMethod("org.freedesktop.login1.Manager", "ActivateSession", "s", "", note("logind activate"))
seat = ("org.freedesktop.DisplayManager", "/org/freedesktop/DisplayManager/Seat0", "org.freedesktop.DisplayManager.Seat")
subprocess.Popen([sys.executable, "-m", "dbusmock", "--system", *seat])
bus = wait(seat[0])
manager = dbus.Interface(bus.get_object(*seat[:2]), dbusmock.MOCK_IFACE)
manager.AddProperty(seat[2], "CanSwitch", True)
manager.AddMethod(seat[2], "SwitchToGreeter", "", "", note("manager greeter"))
open("/tmp/devices-ready", "w").close()
