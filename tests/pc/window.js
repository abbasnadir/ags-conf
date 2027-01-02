// A window of some other program. Its name is the class that Hyprland sees.
import Gtk from "gi://Gtk?version=4.0"
import System from "system"

const name = System.programArgs[0]
const app = new Gtk.Application({ applicationId: `test.${name}` })
app.connect("activate", () => new Gtk.ApplicationWindow({ application: app, title: `${name} <b>window</b>`, defaultWidth: 400, defaultHeight: 300 }).present())
app.run([])
