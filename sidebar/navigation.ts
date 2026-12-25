// Which page and tab of the sidebar is open.
import { createState } from "gnim"

type Page = "main" | "wifi" | "bluetooth" | "audio"
type Tab = "notifications" | "calendar"

export const [page, setPage] = createState<Page>("main")
export const [tab, setTab] = createState<Tab>("notifications")
