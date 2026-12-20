param(
    [string]$JdkHome = "",
    [string]$BuildTools = "",
    [string]$AndroidJar = ""
)

$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

if (-not $JdkHome) {
    if ($env:JAVA_HOME) { $JdkHome = $env:JAVA_HOME }
    elseif (Test-Path (Join-Path $PSScriptRoot "..\_toolchain\jdk\bin\javac.exe")) {
        $JdkHome = (Resolve-Path (Join-Path $PSScriptRoot "..\_toolchain\jdk")).Path
    }
}
if (-not $BuildTools) {
    if (Test-Path (Join-Path $PSScriptRoot "..\_toolchain\build-tools\aapt2.exe")) {
        $BuildTools = (Resolve-Path (Join-Path $PSScriptRoot "..\_toolchain\build-tools")).Path
    }
}
if (-not $AndroidJar) {
    if ($env:ANDROID_HOME -and (Test-Path (Join-Path $env:ANDROID_HOME "platforms\android-29\android.jar"))) {
        $AndroidJar = Join-Path $env:ANDROID_HOME "platforms\android-29\android.jar"
    } else {
        $AndroidJar = Join-Path $PSScriptRoot "android.jar"
    }
}

if (-not $JdkHome -or -not (Test-Path (Join-Path $JdkHome "bin\javac.exe"))) {
    throw "找不到 JDK。传入 -JdkHome，或把 JDK 放到 ..\_toolchain\jdk。"
}
if (-not $BuildTools -or -not (Test-Path (Join-Path $BuildTools "aapt2.exe"))) {
    throw "找不到 Android build-tools。传入 -BuildTools，或把 build-tools 放到 ..\_toolchain\build-tools。"
}
if (-not (Test-Path $AndroidJar)) {
    throw "找不到 android.jar。"
}

$env:JAVA_HOME = (Resolve-Path -LiteralPath $JdkHome).Path
$env:Path = (Join-Path $env:JAVA_HOME "bin") + ";" + $env:Path
$Aapt2 = Join-Path $BuildTools "aapt2.exe"
$D8 = Join-Path $BuildTools "d8.bat"
$ApkSigner = Join-Path $BuildTools "apksigner.bat"
$Javac = Join-Path $env:JAVA_HOME "bin\javac.exe"
$Jar = Join-Path $env:JAVA_HOME "bin\jar.exe"

foreach ($tool in @($Aapt2, $D8, $ApkSigner, $Javac, $Jar)) {
    if (-not (Test-Path $tool)) { throw "找不到构建工具：$tool" }
}

if (Test-Path build) { Remove-Item -LiteralPath build -Recurse -Force }
if (Test-Path dist) { Remove-Item -LiteralPath dist -Recurse -Force }
New-Item -ItemType Directory -Path build\gen, build\classes, build\dex, dist | Out-Null

Write-Host "== compile resources =="
& $Aapt2 compile --dir res -o build\res.zip
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile 失败" }

Write-Host "== link resources =="
& $Aapt2 link -o build\base.apk -I $AndroidJar --manifest AndroidManifest.xml -R build\res.zip -A assets --java build\gen --auto-add-overlay
if ($LASTEXITCODE -ne 0) { throw "aapt2 link 失败" }

Write-Host "== compile java =="
$sources = @()
$sources += (Get-ChildItem -LiteralPath src -Recurse -Filter *.java | ForEach-Object { $_.FullName })
$sources += (Get-ChildItem -LiteralPath build\gen -Recurse -Filter *.java | ForEach-Object { $_.FullName })
& $Javac -encoding UTF-8 -Xlint:-options -source 8 -target 8 -classpath $AndroidJar -d build\classes @sources
if ($LASTEXITCODE -ne 0) { throw "javac 失败" }

Write-Host "== dex =="
& $Jar cf build\classes.jar -C build\classes .
if ($LASTEXITCODE -ne 0) { throw "jar 失败" }
& $D8 --lib $AndroidJar --min-api 24 --release --output build\dex build\classes.jar
if ($LASTEXITCODE -ne 0) { throw "d8 失败" }

Write-Host "== pack and align =="
& node tools\pack.mjs build\base.apk build\dex\classes.dex build\unsigned-aligned.apk
if ($LASTEXITCODE -ne 0) { throw "pack 失败" }

Write-Host "== sign =="
New-Item -ItemType Directory -Force -Path signing | Out-Null
if (-not (Test-Path signing\whalechat.keystore)) {
    & (Join-Path $env:JAVA_HOME "bin\keytool.exe") -genkeypair -keystore signing\whalechat.keystore -alias whalechat -keyalg RSA -keysize 2048 -validity 10000 -storepass whalechat123 -keypass whalechat123 -dname "CN=OhWhale, OU=Local, O=WhaleLife, C=CN"
}
& $ApkSigner sign --v4-signing-enabled false --ks signing\whalechat.keystore --ks-key-alias whalechat --ks-pass pass:whalechat123 --key-pass pass:whalechat123 --out dist\OhWhale-v11.58.0.apk build\unsigned-aligned.apk
if ($LASTEXITCODE -ne 0) { throw "apksigner sign 失败" }

& $ApkSigner verify --verbose --print-certs dist\OhWhale-v11.58.0.apk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify 失败" }

$outFile = "哦鲸鲸-v11.58.0.apk"
Move-Item -LiteralPath dist\OhWhale-v11.58.0.apk -Destination (Join-Path dist $outFile) -Force
Get-Item -LiteralPath (Join-Path dist $outFile) | Select-Object FullName, Length, LastWriteTime
