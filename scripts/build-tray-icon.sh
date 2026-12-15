#!/usr/bin/env bash
# Redraws the macOS menu bar icon (a 44 px template PNG) from its SVG. Needs rsvg-convert (brew install librsvg).
set -euo pipefail
cd "$(dirname "$0")/../src-tauri/icons"
rsvg-convert --width 44 --height 44 tray-template.svg --output tray-template.png
