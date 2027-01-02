import { useScreens } from "../customize"
import { area } from "../lib"

area("customize-bar", () => useScreens((path) => path.startsWith("bar")))
