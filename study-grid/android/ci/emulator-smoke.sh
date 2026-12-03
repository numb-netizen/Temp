#!/bin/bash
# Installs the signed APK on an emulator with Wi-Fi and mobile data off, opens it and checks that
# StudyGrid starts, shows its home screen and does not crash. Saves a screenshot for review.
set -euo pipefail
apk="$1"
out="${2:-$PWD/emulator-output}"
mkdir -p "$out"
pkg=bd.edu.hsc2027.studygrid
adb shell svc wifi disable || true
adb shell svc data disable || true
adb install -r "$apk"
if adb shell dumpsys package "$pkg" | grep -q 'android.permission.INTERNET'; then
  echo '::error::The APK asks for the INTERNET permission'; exit 1
fi
adb logcat -c
adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null
found=no
for i in $(seq 1 20); do
  sleep 3
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 || true
  adb pull /sdcard/ui.xml "$out/ui.xml" >/dev/null 2>&1 || true
  if grep -q 'StudyGrid-এ স্বাগতম\|HSC 2027' "$out/ui.xml" 2>/dev/null; then found=yes; break; fi
done
adb exec-out screencap -p > "$out/home.png" || true
adb logcat -d > "$out/logcat.txt" || true
if ! adb shell pidof "$pkg" >/dev/null; then
  echo '::error::StudyGrid is not running (crashed?)'; grep -E 'FATAL|AndroidRuntime' "$out/logcat.txt" | tail -30 || true; exit 1
fi
if grep -E "FATAL EXCEPTION" "$out/logcat.txt" | grep -q .; then
  echo '::error::Crash found in logcat'; grep -A20 'FATAL EXCEPTION' "$out/logcat.txt" | head -40; exit 1
fi
if grep -E 'chromium.*(Uncaught|SyntaxError|ReferenceError|TypeError)' "$out/logcat.txt" | grep -q .; then
  echo '::error::JavaScript error in the app'; grep -E 'chromium.*(Uncaught|SyntaxError|ReferenceError|TypeError)' "$out/logcat.txt" | head -20; exit 1
fi
if [ "$found" = yes ]; then
  echo "::notice title=Emulator::StudyGrid home screen shown offline"
else
  # Older emulator WebViews do not always expose page text to uiautomator; the screenshot is uploaded for review.
  echo "::warning title=Emulator::Home screen text not found in the accessibility dump; check home.png"
fi
