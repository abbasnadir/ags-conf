# Somebody used other chatbots before, one of them in their own network.
mkdir -p "$HOME/.local/state/ags-shell" "$HOME/.cache/ags-ai-chat/favicons"
echo '{ "providers": [{ "name": "ChatGPT", "badge": "G", "url": "https://chatgpt.com" }, { "name": "Mine", "badge": "M", "url": "http://127.0.0.1:11434/page" }], "lastSelected": "http://127.0.0.1:11434/page" }' >"$HOME/.local/state/ags-shell/web-chats.json"
cp /src/assets/themes/panda/pictures/leaves-2.png "$HOME/.cache/ags-ai-chat/favicons/chatgpt.com.png"
