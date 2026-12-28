// How long animations of the shell take, from Customize > Personalization > Animations.
import { settings } from "./options"

const SPEED = { off: 0, fast: 0.6, normal: 1, slow: 1.7 }

/** Milliseconds for something that normally takes `ms`. */
export const animated = (ms: number) => settings.animations.speed.get((s) => Math.round(ms * (SPEED[s] ?? 1)))

/** Points of a cubic Bézier curve */
const CURVES = {
    smooth: [0.2, 0, 0, 1],
    springy: [0.34, 1.9, 0.5, 1],
    snappy: [0.05, 0.7, 0.1, 1],
    even: [0, 0, 1, 1],
}

/** How things on the lock screen move. The buttons and hyprlock use the same one. */
export const lockCurve = () => CURVES[settings.lock.curve.peek()] ?? CURVES.springy
