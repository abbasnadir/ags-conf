- **Network & Bluetooth Management**
  - Control `nmcli`/Bluetooth via internal UI (avoid TUI)
  - Passwords should auto-persist without re-prompting

- **Wi-Fi Portal Handling**
  - System disconnects when Wi-Fi requires portal-based login (e.g., browser sign-in)
  - Example: Should open portal page (like Windows) instead of failing

- **Settings overlap & sync issues**  
  Some settings (e.g., minimum windows, "always in bar") overlap. They are handled but could be better synced.

- **"Same as others" option**  
  Replace with default option for clear separation.

- **Workspace icon persistence**  
  Default workspace icon remains visible even when set to "nothing".

- **In overview size setting**  
  Size adjustment for "In the overview" does nothing (unclear purpose).

- **Shortcuts overlap & sync**
  - Workspace/custom shortcuts must auto-read from `hyprland.lua`
  - Repeating shortcuts (e.g., screenshots) exist across multiple places
  - `hyprland.lua` should be the primary source for all shortcuts

- **Editing shortcuts**  
  How do you edit shortcuts? Is writing directly to `hyprland.lua` dangerous?

- **AI chat blur**  
  Add option to set blur for AI chat.

- **Recurring AI chat bug**  
  Websites force display beyond current web view (e.g., login pages) – fixed previously but reappeared.

- **Slider heads placement**  
  Improperly positioned slider heads in settings (e.g., opacity).

- **Bar adjustment**  
  Bars should be adjustable via dragging (not separate "earlier/later/hide" settings).

- **Battery color effect**  
  Battery color setting doesn't update rounded corners in top bar.

- **Clock/time formatting**  
  Option to customize clock/time appearance and format.

- **User file safety**  
  Prepared for manual file operations (e.g., deleting/altering wallpapers)?

- **Shortcuts list**  
  Keyboard shortcuts list hasn't been updated or made accessible

model name blinks weirdly when it's processing an input in AI-chat

when we click new chat in AI-chat it opens a new chat with no idea where previous one goes, it'd be good if you could clarify that

When we switch to "both" while adjusting bars it should clearly tell if any of the bar setting is different in both (with a question mark maybe or something like that)
