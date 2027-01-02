# A music player with one song, on the session bus. Writes down what it was told.
import dbus, dbus.service
from dbus.mainloop.glib import DBusGMainLoop
from gi.repository import GLib

ROOT, PLAYER, PROPERTIES = "org.mpris.MediaPlayer2", "org.mpris.MediaPlayer2.Player", "org.freedesktop.DBus.Properties"
COVER = "file:///src/assets/themes/panda/pictures/leaves-2.png"

class Player(dbus.service.Object):
    def __init__(self, bus, name):
        super().__init__(dbus.service.BusName(f"{ROOT}.{name}", bus), "/org/mpris/MediaPlayer2")
        self.values = {
            ROOT: {"CanQuit": True, "CanRaise": True, "HasTrackList": False, "Identity": name.title(), "DesktopEntry": name, "SupportedUriSchemes": dbus.Array([], "s"), "SupportedMimeTypes": dbus.Array([], "s")},
            PLAYER: {
                "PlaybackStatus": "Paused", "LoopStatus": "None", "Rate": 1.0, "MinimumRate": 1.0, "MaximumRate": 1.0, "Shuffle": False, "Volume": 1.0, "Position": dbus.Int64(30_000_000),
                "Metadata": dbus.Dictionary({"mpris:trackid": dbus.ObjectPath("/song/1"), "mpris:length": dbus.Int64(200_000_000), "mpris:artUrl": COVER, "xesam:title": "Song <i>one</i>", "xesam:artist": dbus.Array(["Somebody"], "s"), "xesam:album": "Album"}, "sv"),
                "CanGoNext": True, "CanGoPrevious": True, "CanPlay": True, "CanPause": True, "CanSeek": True, "CanControl": True,
            },
        }

    def change(self, **values):
        self.values[PLAYER].update(values)
        self.PropertiesChanged(PLAYER, values, [])

    def note(self, what):
        with open("/tmp/calls.log", "a") as f: f.write(f"player {what}\n")

    @dbus.service.method(PROPERTIES, "ss", "v")
    def Get(self, interface, name): return self.values[interface][name]
    @dbus.service.method(PROPERTIES, "s", "a{sv}")
    def GetAll(self, interface): return dbus.Dictionary(self.values.get(interface, {}), "sv")
    @dbus.service.method(PROPERTIES, "ssv")
    def Set(self, interface, name, value): self.note(f"set {name} {value}"); self.change(**{name: value})
    @dbus.service.signal(PROPERTIES, "sa{sv}as")
    def PropertiesChanged(self, interface, changed, invalidated): pass
    @dbus.service.method(ROOT)
    def Raise(self): self.note("raise")
    @dbus.service.method(ROOT)
    def Quit(self): self.note("quit")
    @dbus.service.method(PLAYER)
    def PlayPause(self): self.note("play-pause"); self.change(PlaybackStatus="Paused" if self.values[PLAYER]["PlaybackStatus"] == "Playing" else "Playing")
    @dbus.service.method(PLAYER)
    def Play(self): self.note("play"); self.change(PlaybackStatus="Playing")
    @dbus.service.method(PLAYER)
    def Pause(self): self.note("pause"); self.change(PlaybackStatus="Paused")
    @dbus.service.method(PLAYER)
    def Next(self): self.note("next")
    @dbus.service.method(PLAYER)
    def Previous(self): self.note("previous")
    @dbus.service.method(PLAYER, "x")
    def Seek(self, by): self.note(f"seek {by}")
    @dbus.service.method(PLAYER, "ox")
    def SetPosition(self, track, at): self.note(f"position {at}"); self.values[PLAYER]["Position"] = at

DBusGMainLoop(set_as_default=True)
# Each needs a connection of its own, because both are at the same path.
players = [Player(dbus.SessionBus(private=True), name) for name in ("music", "video")]
GLib.MainLoop().run()
