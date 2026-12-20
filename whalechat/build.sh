#!/data/data/com.termux/files/usr/bin/sh
set -e
cd "$(dirname "$0")"

rm -rf build dist
mkdir -p build/gen build/classes build/dex dist

echo "== compile resources =="
aapt2 compile --dir res -o build/res.zip

echo "== link resources =="
aapt2 link -o build/base.apk \
  -I android.jar \
  --manifest AndroidManifest.xml \
  -R build/res.zip \
  -A assets \
  --java build/gen \
  --auto-add-overlay

echo "== compile java =="
javac -encoding UTF-8 -Xlint:-options -source 8 -target 8 -classpath android.jar \
  -d build/classes \
  $(find src build/gen -name '*.java')

echo "== dex =="
jar cf build/classes.jar -C build/classes .
d8 --lib android.jar --min-api 24 --release --output build/dex build/classes.jar

echo "== pack and align =="
node tools/pack.mjs build/base.apk build/dex/classes.dex build/unsigned-aligned.apk

echo "== sign =="
mkdir -p signing
if [ ! -f signing/whalechat.keystore ]; then
  keytool -genkeypair \
    -keystore signing/whalechat.keystore \
    -alias whalechat \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass whalechat123 \
    -keypass whalechat123 \
    -dname "CN=WhaleChat, OU=Local, O=WhaleLife, C=CN" >/dev/null 2>&1
fi
apksigner sign \
  --v4-signing-enabled false \
  --ks signing/whalechat.keystore \
  --ks-key-alias whalechat \
  --ks-pass pass:whalechat123 \
  --key-pass pass:whalechat123 \
  --out dist/OhWhale-v11.58.0.apk \
  build/unsigned-aligned.apk

apksigner verify --verbose --print-certs dist/OhWhale-v11.58.0.apk
mv dist/OhWhale-v11.58.0.apk "dist/哦鲸鲸-v11.58.0.apk"
ls -lh "dist/哦鲸鲸-v11.58.0.apk"
