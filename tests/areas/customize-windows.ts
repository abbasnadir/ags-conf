import { useScreens } from "../customize"
import { area } from "../lib"

area("customize-windows", () => useScreens((path) => path.startsWith("windows")))
