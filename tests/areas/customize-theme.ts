import { useScreens } from "../customize"
import { area } from "../lib"

area("customize-theme", () => useScreens((path) => path.startsWith("theme")))
