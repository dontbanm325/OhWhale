#!/usr/bin/env bash
# Build Oh Whale (哦鲸鲸) on a PC with the Android SDK command-line build tools.
#
# Requirements:
#   - JDK 17 or newer (javac, jar, keytool)
#   - Android SDK platform 29 (or the bundled android.jar)
#   - Android SDK build-tools (aapt2, d8, apksigner, zipalign)
#   - zip
#   - Node.js (tools/pack.mjs repacks the APK, adds classes.dex and native-libs/arm64-v8a/*.so)
#
# Usage:
#   ANDROID_HOME="$HOME/Android/Sdk" BUILD_TOOLS_VERSION=29.0.3 bash build-pc.sh
set -euo pipefail
cd "$(dirname "$0")"

: "${ANDROID_HOME:?请先设置 ANDROID_HOME，例如 ~/Android/Sdk}"
: "${BUILD_TOOLS_VERSION:=29.0.3}"

BT="$ANDROID_HOME/build-tools/$BUILD_TOOLS_VERSION"
AAPT2="$BT/aapt2"
D8="$BT/d8"
APKSIGNER="$BT/apksigner"
ANDROID_JAR="$ANDROID_HOME/platforms/android-29/android.jar"

for tool in "$AAPT2" "$D8" "$APKSIGNER"; do
  [ -x "$tool" ] || { echo "找不到 $tool"; exit 1; }
done
[ -f "$ANDROID_JAR" ] || { echo "找不到 $ANDROID_JAR"; exit 1; }

rm -rf build dist
mkdir -p build/gen build/classes build/dex dist

echo "== compile resources =="
"$AAPT2" compile --dir res -o build/res.zip

echo "== link resources =="
"$AAPT2" link -o build/base.apk \
  -I "$ANDROID_JAR" \
  --manifest AndroidManifest.xml \
  -R build/res.zip \
  -A assets \
  --java build/gen \
  --auto-add-overlay

echo "== compile java =="
javac -encoding UTF-8 -Xlint:-options -source 8 -target 8 -classpath "$ANDROID_JAR" \
  -d build/classes \
  $(find src build/gen -name '*.java')

echo "== dex =="
jar cf build/classes.jar -C build/classes .
"$D8" --lib "$ANDROID_JAR" --min-api 24 --release --output build/dex build/classes.jar

echo "== pack and align =="
node tools/pack.mjs build/base.apk build/dex/classes.dex build/unsigned-aligned.apk

echo "== sign =="
KEYSTORE_FILE="${KEYSTORE_FILE:-signing/whalechat.keystore}"
KEY_ALIAS="${KEY_ALIAS:-whalechat}"
KEYSTORE_PASSWORD="${KEYSTORE_PASSWORD:-whalechat123}"
KEY_PASSWORD="${KEY_PASSWORD:-$KEYSTORE_PASSWORD}"
mkdir -p signing "$(dirname "$KEYSTORE_FILE")"
if [ ! -f "$KEYSTORE_FILE" ]; then
  keytool -genkeypair \
    -keystore "$KEYSTORE_FILE" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass "$KEYSTORE_PASSWORD" \
    -keypass "$KEY_PASSWORD" \
    -dname "CN=WhaleChat, OU=Local, O=WhaleLife, C=CN" >/dev/null 2>&1
fi
# build-tools 29.0.3 的 apksigner 没有 --v4-signing-enabled（30+ 才有），按支持情况决定是否加
V4_FLAG=""
if "$APKSIGNER" sign --help 2>&1 | grep -q -- "--v4-signing-enabled"; then
  V4_FLAG="--v4-signing-enabled false"
fi
"$APKSIGNER" sign \
  $V4_FLAG \
  --ks "$KEYSTORE_FILE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$KEYSTORE_PASSWORD" \
  --key-pass "pass:$KEY_PASSWORD" \
  --out dist/OhWhale-v11.58.0.apk \
  build/unsigned-aligned.apk

"$APKSIGNER" verify --verbose --print-certs dist/OhWhale-v11.58.0.apk
mv dist/OhWhale-v11.58.0.apk "dist/哦鲸鲸-v11.58.0.apk"
ls -lh "dist/哦鲸鲸-v11.58.0.apk"
