// Power profile, only through the org.freedesktop.UPower.PowerProfiles service, which power-profiles-daemon
// and tuned-ppd provide. It knows the hardware, so nothing here depends on the laptop.
import AstalPowerProfiles from "gi://AstalPowerProfiles"
import { createBinding } from "gnim"
import { SAFE_MODE, timeout } from "../../lib/util"

// Only through the org.freedesktop.UPower.PowerProfiles service, which power-profiles-daemon and
// tuned-ppd provide. It knows the hardware, so nothing here depends on the laptop.
export type PowerProfile = "power-saver" | "balanced" | "performance"

const powerProfiles = AstalPowerProfiles.get_default()
export const powerProfile = createBinding(powerProfiles, "activeProfile")

/** What this PC supports; empty when the service isn't running. */
export const profileChoices = (powerProfiles.get_profiles() ?? []).map((p) => p.profile as PowerProfile)

/** Resolves to false when the system refused the change. */
export async function setPowerProfile(profile: PowerProfile): Promise<boolean> {
    if (SAFE_MODE || !profileChoices.includes(profile)) return SAFE_MODE
    powerProfiles.set_active_profile(profile)
    await new Promise<void>((done) => timeout(500, done))
    return powerProfiles.activeProfile === profile
}
