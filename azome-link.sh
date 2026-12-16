
#!/usr/bin/env bash

set -euo pipefail

CONFIG_DIR="config/local"
LINK_NAME="app-config.json"

if [[ ! -d "$CONFIG_DIR" ]]; then
    echo "Error: Directory '$CONFIG_DIR' not found." >&2
    exit 1
fi

configs=("$CONFIG_DIR"/app-config-*.json)

current=""
if [[ -L "$CONFIG_DIR/$LINK_NAME" ]]; then
    current=$(readlink "$CONFIG_DIR/$LINK_NAME")
fi

if [[ $# -gt 0 ]]; then
    target="app-config-$1.json"

    if [[ ! -f "$CONFIG_DIR/$target" ]]; then
        echo "Error: Configuration '$1' not found."
        echo
        exit 1
    fi

    ln -sf "$target" "$CONFIG_DIR/$LINK_NAME"
    current="$target"
    echo "Switched to: $1"
    exit 0
fi

for config in "${configs[@]}"; do
    name="${config##*/app-config-}"
    name="${name%.json}"

    if [[ "app-config-$name.json" == "$current" ]]; then
        printf "* %s\n" "$name"
    else
        printf "  %s\n" "$name"
    fi
done

