# StudyGrid – অফলাইন Android অ্যাপ

বন্ধুর বানানো **Study-Grid Pro** (`original/Study-Grid Pro.html`) থেকে তৈরি, পুরোপুরি অফলাইন পড়ার পরিকল্পনার অ্যাপ।
ইন্টারনেট ছাড়াই সব কাজ করে; অ্যাপের ইন্টারনেট অনুমতিই নেই। সব তথ্য শুধু ফোনে থাকে।

**ডাউনলোড (টেস্ট বিল্ড):** [Releases → studygrid-v1.0.0-test](https://github.com/numb-netizen/Temp/releases/tag/studygrid-v1.0.0-test)

## যা আছে
- বাংলা / English: সেটিংস থেকে বদলানো যায় (প্রথমবার বাংলা)।
- **এক চাপে HSC 2027**: বিভাগ বাছাই করলে সব বিষয় আর বইয়ের অধ্যায় যোগ হয় (ওয়েবসাইটের অধ্যায় ট্র্যাকার থেকে নেওয়া), পরীক্ষার তারিখ ৬ জুন ২০২৭ (বদলানো যায়)।
- পরীক্ষা → বিষয় → অধ্যায় → উপ-বিষয়, টিক, রিভিশনের অবস্থা, অধ্যায়ের নোট (লেখা, গুরুত্বপূর্ণ পয়েন্ট, লিংক, একটি ছবি)।
- পোমোডোরো টাইমার: অ্যাপ বন্ধ থাকলেও ঠিক সময়ে শেষ হয়, নোটিফিকেশন আর কম্পন দেয়, পড়ার মিনিট অধ্যায়ে যোগ হয়।
- টাইমার ছাড়া পড়া মিনিট নিজে যোগ করা, দৈনিক লক্ষ্য (প্রতিদিনের লক্ষ্য প্রতিদিন আলাদা টিক), প্রতিদিন পড়ার রিমাইন্ডার।
- পরিসংখ্যান: সিলেবাস, ৭ দিনের চার্ট, টানা পড়ার দিন, সেশনের তালিকা।
- ব্যাকআপ ফাইল সেভ ও ফেরত আনা (বন্ধুর আগের অ্যাপের ব্যাকআপও চলে)। খোঁজা, ডার্ক/লাইট থিম।

## English summary
Offline Android version of Study-Grid Pro. No network access (no INTERNET permission, strict CSP, all
requests to anything but the bundled files are refused), Bangla/English UI, HSC 2027 chapters from
`site/tracker.html`, local-day dates, a timestamp-based Pomodoro timer with Android alarms, validated
backups, no inline handlers.

| Path | What |
|---|---|
| `web/` | The app (HTML/CSS/JS). `hsc-data.js`, `fonts.css`, `fonts/`, `tailwind.css` are generated. |
| `scripts/build.cjs` | Regenerates the files above (`--check` verifies them, used in CI). |
| `tests/` | Unit tests (`node --test tests/*.test.cjs`) and a Chromium test with all network blocked (`tests/browser.cjs`). |
| `android/` | WebView shell: `AssetServer` (bundled files only), `AndroidBridge` (save file, alarms, vibration, theme), back button. |
| `original/` | The friend's original HTML, unchanged, for reference. |

Build locally: `npm ci && node scripts/build.cjs && node --test tests/*.test.cjs`, then
`cd android && ./gradlew assembleRelease` (Android SDK 36, Java 17). CI: `.github/workflows/studygrid-android.yml`.

Signing: temporary public test key, see `android/test-signing/README.md`.
