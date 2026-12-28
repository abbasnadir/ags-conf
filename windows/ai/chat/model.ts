// The service and model picked by the user.
import { createComputed } from "gnim"
import { DEFAULT_MODELS, DEFAULT_URLS, ProviderId } from "../../../shared/services/desktop/ai/providers"
import { isAllowed } from "../../../shared/services/desktop/ai/servers"
import { settings } from "../../../shared/settings/options"

export const currentModel = createComputed(() => {
    const p = settings.ai.provider()
    return settings.ai.models()[p] || DEFAULT_MODELS[p as ProviderId] || ""
})

export function modelFor(provider: ProviderId) {
    return settings.ai.models.peek()[provider]?.trim() || DEFAULT_MODELS[provider]
}

const addresses = { openai: settings.ai.openaiBaseUrl, ollama: settings.ai.ollamaUrl }

export function baseUrlFor(provider: string) {
    return provider === "openai" || provider === "ollama" ? addresses[provider]() : ""
}

/** "" goes back to the default. False when it isn't a web address. */
export function setBaseUrl(provider: keyof typeof addresses, url: string) {
    const option = addresses[provider]
    option.set(url || DEFAULT_URLS[provider])
    return option.peek() === (url || DEFAULT_URLS[provider])
}

/** Whether the service in use may get anything */
export const serverAllowed = createComputed(() => isAllowed(settings.ai.provider(), baseUrlFor(settings.ai.provider())))

export function setModel(provider: ProviderId, model: string) {
    const cur = settings.ai.models.peek()
    if (cur[provider] === model) return
    settings.ai.models.set({ ...cur, [provider]: model })
}
