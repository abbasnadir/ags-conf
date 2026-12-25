// Makes an option out of one entry in a bigger setting.
import { createComputed } from "gnim"
import { Option } from "../../../../shared/settings/store"

export function option<T>(read: () => T, set: (value: T) => void): Option<T> {
    const get = createComputed(read)
    const o = (() => get()) as Option<T>
    o.get = get
    o.peek = () => get.peek()
    o.set = set
    return o
}
