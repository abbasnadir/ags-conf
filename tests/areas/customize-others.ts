import { useScreens } from "../customize"
import { area } from "../lib"

area("customize-others", () => useScreens((path) => !/^(theme|bar|sidebar|windows)/.test(path)))
