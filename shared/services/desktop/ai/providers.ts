// The AI services the chat can use, and their default models.

export type ProviderId = "gemini" | "openai" | "ollama"

interface ProviderInfo {
    id: ProviderId
    name: string
    icon: string
    /** whether requests fail without a key */
    needsKey: boolean
}

export const PROVIDERS: ProviderInfo[] = [
    { id: "gemini", name: "Gemini", icon: "auto_awesome", needsKey: true },
    { id: "openai", name: "OpenAI-compatible", icon: "smart_toy", needsKey: false },
    { id: "ollama", name: "Ollama", icon: "memory", needsKey: false },
]

export const DEFAULT_MODELS: Record<ProviderId, string> = {
    gemini: "gemini-2.5-flash",
    openai: "gpt-4o-mini",
    ollama: "llama3.2",
}

/** For services whose address can be changed */
export const DEFAULT_URLS = {
    openai: "https://api.openai.com/v1",
    ollama: "http://localhost:11434",
}

export function providerInfo(id: string): ProviderInfo {
    return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0]
}
