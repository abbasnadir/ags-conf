// API keys, stored in the keyring.
import Secret from "gi://Secret"
import { providerInfo } from "./providers"

const schema = Secret.Schema.new("io.ags-shell.ai", Secret.SchemaFlags.NONE, {
    provider: Secret.SchemaAttributeType.STRING,
})

const keyCache = new Map<string, string>()

export function getApiKey(provider: string): Promise<string> {
    const hit = keyCache.get(provider)
    if (hit !== undefined) return Promise.resolve(hit)
    return new Promise((resolve) => {
        Secret.password_lookup(schema, { provider }, null, (_src, res) => {
            try {
                const key = Secret.password_lookup_finish(res) ?? ""
                keyCache.set(provider, key)
                resolve(key)
            } catch (e) {
                console.error(`ai: keyring lookup for ${provider} failed:`, e)
                resolve("")
            }
        })
    })
}

/** Stores the key in the GNOME keyring; an empty key removes it. */
export function setApiKey(provider: string, key: string): Promise<boolean> {
    key = key.trim()
    return new Promise((resolve) => {
        const done = (ok: boolean) => {
            if (ok) keyCache.set(provider, key)
            resolve(ok)
        }
        if (!key) {
            Secret.password_clear(schema, { provider }, null, (_src, res) => {
                try {
                    Secret.password_clear_finish(res)
                    done(true)
                } catch (e) {
                    console.error(`ai: keyring clear for ${provider} failed:`, e)
                    done(false)
                }
            })
            return
        }
        Secret.password_store(
            schema,
            { provider },
            Secret.COLLECTION_DEFAULT,
            `AGS shell AI key (${providerInfo(provider).name})`,
            key,
            null,
            (_src, res) => {
                try {
                    done(Secret.password_store_finish(res))
                } catch (e) {
                    console.error(`ai: keyring store for ${provider} failed:`, e)
                    done(false)
                }
            },
        )
    })
}
