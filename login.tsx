// Starts the login screen. It is a program of its own, which greetd runs before anybody is logged in.
// system/login/setup.sh installs it.
import app from "ags/gtk4/app"
import GLib from "gi://GLib"
import style from "./styles/main.scss"
import { initTheme } from "./shared/services/look/theme"
import { showLogin } from "./windows/lock/login/login"

app.start({
    instanceName: "ags-login",
    main() {
        GLib.unsetenv("LD_PRELOAD")
        initTheme(style)
        showLogin().catch((e) => {
            console.error("the login screen can't be shown:", e)
            app.quit(1)
        })
    },
})
