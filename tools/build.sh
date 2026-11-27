#!/usr/bin/env bash
# Usage: bash tools/build.sh debug      -> android/app/build/outputs/apk/debug/app-debug.apk
#        bash tools/build.sh release    -> signed AAB for Google Play (needs keystore, see README)
set -euo pipefail
cd "$(dirname "$0")/.."
MODE="${1:-debug}"
node tools/build.mjs   # src/ -> www/index.html
[ -d node_modules ] || npm install
if [ ! -d android ]; then
  npx cap add android
  npx capacitor-assets generate --android || true
fi
node tools/apply-android-security.mjs
npx cap sync android
cd android
if [ "$MODE" = "debug" ]; then
  ./gradlew assembleDebug
  echo; echo "APK: $(pwd)/app/build/outputs/apk/debug/app-debug.apk"
else
  : "${KEYSTORE_FILE:?set KEYSTORE_FILE to your .jks path}"; : "${KEYSTORE_PASSWORD:?}"; : "${KEY_ALIAS:?}"
  ./gradlew bundleRelease
  AAB=app/build/outputs/bundle/release/app-release.aab
  jarsigner -keystore "$KEYSTORE_FILE" -storepass "$KEYSTORE_PASSWORD" -sigalg SHA256withRSA -digestalg SHA-256 "$AAB" "$KEY_ALIAS"
  echo; echo "Signed AAB for Play Store: $(pwd)/$AAB"
fi
