# A program with an icon in the tray, and a menu on it. Writes down what it was told. With "menu" it has nothing but its menu, with "plain" none.
import sys
import dbus, dbus.service
from dbus.mainloop.glib import DBusGMainLoop
from gi.repository import GLib

ITEM, MENU = "org.kde.StatusNotifierItem", "com.canonical.dbusmenu"

def note(what):
    with open("/tmp/calls.log", "a") as f: f.write(f"tray {what}\n")

class WithProperties(dbus.service.Object):
    @dbus.service.method(dbus.PROPERTIES_IFACE, "ss", "v")
    def Get(self, interface, name): return self.values[name]
    @dbus.service.method(dbus.PROPERTIES_IFACE, "s", "a{sv}")
    def GetAll(self, interface): return dbus.Dictionary(self.values, "sv")

class Item(WithProperties):
    values = {
        "Category": "ApplicationStatus", "Id": "fake", "Title": "", "Status": "Active", "WindowId": dbus.Int32(0), "IconName": "folder", "ItemIsMenu": False, "Menu": dbus.ObjectPath("/Menu"),
        "ToolTip": dbus.Struct(["", dbus.Array([], "(iiay)"), "Fake <b>app</b>", "Two & three"], signature="sa(iiay)ss"),
    }
    @dbus.service.method(ITEM, "ii")
    def Activate(self, x, y): note("activate")
    @dbus.service.method(ITEM, "ii")
    def SecondaryActivate(self, x, y): note("second")
    @dbus.service.method(ITEM, "ii")
    def ContextMenu(self, x, y): note("menu")

KIND = (sys.argv + [""])[1]
Item.values["ItemIsMenu"] = KIND == "menu"
Item.values["Id"] = Item.values["Title"] = f"fake {KIND}".strip()
if KIND == "plain": del Item.values["Menu"]

class Menu(WithProperties):
    values = {"Version": dbus.UInt32(3), "TextDirection": "ltr", "Status": "normal", "IconThemePath": dbus.Array([], "s")}
    @dbus.service.method(MENU, "iias", "u(ia{sv}av)")
    def GetLayout(self, parent, depth, names):
        entry = dbus.Struct([dbus.Int32(1), dbus.Dictionary({"label": "Quit", "enabled": True, "visible": True}, "sv"), dbus.Array([], "v")], signature="ia{sv}av")
        return dbus.UInt32(1), dbus.Struct([dbus.Int32(0), dbus.Dictionary({"children-display": "submenu"}, "sv"), dbus.Array([entry], "v")], signature="ia{sv}av")
    @dbus.service.method(MENU, "i", "b")
    def AboutToShow(self, entry): note("about to show"); return False
    @dbus.service.method(MENU, "isvu")
    def Event(self, entry, kind, data, time): note(f"{kind} {entry}")
    @dbus.service.method(MENU, "aias", "a(ia{sv})")
    def GetGroupProperties(self, entries, names): return dbus.Array([(e, {"label": "Quit"}) for e in entries], "(ia{sv})")

DBusGMainLoop(set_as_default=True)
bus = dbus.SessionBus()
NAME = f"org.kde.StatusNotifierItem-{len(KIND)}-1"
name = dbus.service.BusName(NAME, bus)
item, menu = Item(bus, "/StatusNotifierItem"), Menu(bus, "/Menu")

def register(owner):
    if owner: dbus.Interface(bus.get_object("org.kde.StatusNotifierWatcher", "/StatusNotifierWatcher"), "org.kde.StatusNotifierWatcher").RegisterStatusNotifierItem(NAME, reply_handler=lambda: None, error_handler=print)
bus.watch_name_owner("org.kde.StatusNotifierWatcher", register)
GLib.MainLoop().run()
