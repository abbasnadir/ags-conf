// The service and model picked by the user.
import { createComputed } from "gnim"
import { DEFAULT_MODELS, ProviderId } from "../../../shared/services/desktop/ai/providers"
import { settings } from "../../../shared/settings/options"

export const currentModel = createComputed(() => {
    const p = settings.ai.provider()
    return settings.ai.models()[p] || DEFAULT_MODELS[p as ProviderId] || ""
})

export function modelFor(provider: ProviderId) {
    return settings.ai.models.peek()[provider]?.trim() || DEFAULT_MODELS[provider]
}

export function baseUrlFor(provider: ProviderId) {
    if (provider === "openai") return settings.ai.openaiBaseUrl.peek()
    if (provider === "ollama") return settings.ai.ollamaUrl.peek()
    return ""
}

export function setModel(provider: ProviderId, model: string) {
    const cur = settings.ai.models.peek()
    if (cur[provider] === model) return
    settings.ai.models.set({ ...cur, [provider]: model })
}
