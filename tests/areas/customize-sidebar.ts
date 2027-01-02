import { useScreens } from "../customize"
import { area } from "../lib"

area("customize-sidebar", () => useScreens((path) => path.startsWith("sidebar")))
