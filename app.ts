import GLib from "gi://GLib"
import app from "ags/gtk4/app"
import style from "./style.scss"
import Bar from "./widget/TopBar/Bar"
import BatteryBar from "./widget/BatteryBar/Bar"
import ChatWindow from "./widget/AIChat/ChatWindow"
import CalendarWindow from "./widget/TopBar/Calendar"
import NetworkWindow from "./widget/TopBar/Network"
import BluetoothWindow from "./widget/TopBar/Bluetooth"
// import NotificationCenter from "./widget/TopBar/NotificationCenter"
import PowerMenuWindow from "./widget/TopBar/PowerMenu"

const env: "production" | "development" = GLib.getenv("NODE_ENV") as "production" | "development" ?? "production";


function startProduction() {
  Bar()
  app.get_monitors().map(BatteryBar)
  ChatWindow()
  CalendarWindow()
  NetworkWindow()
  BluetoothWindow()
  //     NotificationCenter()
  PowerMenuWindow()
  console.log("Starting in production mode");
}


function startDevelopment() {
  
  Bar()
  app.get_monitors().map(BatteryBar)
  ChatWindow()
  CalendarWindow()
  NetworkWindow()
  BluetoothWindow()
  //     NotificationCenter()
  PowerMenuWindow()
  console.log("Starting in development mode");
}

// Start the application in production mode by default
app.start({
  css: style,
  main() {
    if (env === "development") {
      startDevelopment()
    } else {
      startProduction()
    }
  },
})