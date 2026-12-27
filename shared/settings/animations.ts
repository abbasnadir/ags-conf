// How long animations of the shell take, from Customize > Personalization > Animations.
import { settings } from "./options"

const SPEED = { off: 0, fast: 0.6, normal: 1, slow: 1.7 }

/** Milliseconds for something that normally takes `ms`. */
export const animated = (ms: number) => settings.animations.speed.get((s) => Math.round(ms * (SPEED[s] ?? 1)))
