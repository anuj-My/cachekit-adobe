#!/bin/bash
# CacheKit installer for After Effects (Mac). Also prepares the Premiere panel.
cd "$(dirname "$0")" || exit 1

if [ ! -d "ae-cep" ]; then
  echo "Could not find the ae-cep folder. Keep this file inside the dist folder."
  read -r -p "Press Enter to close."
  exit 1
fi

echo "Installing CacheKit..."

# Allow unsigned panels for every recent AE version.
for v in 9 10 11 12 13; do
  defaults write com.adobe.CSXS.$v PlayerDebugMode 1
done
killall cfprefsd 2>/dev/null

# Copy the After Effects panel into place.
DEST="$HOME/Library/Application Support/Adobe/CEP/extensions/com.cachekit.ae"
mkdir -p "$(dirname "$DEST")"
rm -rf "$DEST"
cp -R ae-cep "$DEST"

# Remove the "downloaded from the internet" flag so the panels can load.
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null
xattr -dr com.apple.quarantine premiere-uxp 2>/dev/null

echo ""
echo "Done!"
echo "After Effects: quit it fully (Cmd+Q), reopen, then Window > Extensions > CacheKit"
echo ""
read -r -p "Press Enter to close."
