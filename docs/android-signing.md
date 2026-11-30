# Android অ্যাপের স্থায়ী signing key (Temp)

## কেন দরকার

Android একই অ্যাপের নতুন সংস্করণ তখনই আগেরটার ওপর বসাতে দেয়, যখন দুটো একই key দিয়ে sign করা থাকে।
আগের 1.1, 1.2 ও 1.3 APK প্রতিবার GitHub Actions-এর নতুন অস্থায়ী **debug key** দিয়ে sign হয়েছিল।
তিনটার certificate আলাদা, আর সেই key-গুলো আর কোথাও নেই:

| সংস্করণ | signing certificate SHA-256 |
| --- | --- |
| 1.1 | `ea2b044ffc5c77a1a8aa718f3db35f0b273d168a7965b6c70e17b701f33c9fd5` |
| 1.2 | `c9f3a588c406e970f2273b34468147f0cf58d5df2737bc609063c9f8c06a2f42` |
| 1.3 | `59da78bba41826ba3becc3af929984c6776c657f83c3a46292761ea3e2dec1ce` |

তাই 1.3 থেকে 1.4-এ যেতে **একবার** আনইনস্টল করতে হবে। এর আগে ট্র্যাকার পেজের
[অগ্রগতির ব্যাকআপ](../site/tracker.html) থেকে কোড কপি করে রাখলে টিকগুলো হারাবে না।
1.4 থেকে Web-Linked-Structure-এর স্থায়ী key ব্যবহার হয়। এর পরের সব সংস্করণ আনইনস্টল ছাড়াই আপডেট হবে।

স্থায়ী key-এর public certificate SHA-256: `b272f92a219ddaa5e9e3b9fc25a5a3d8544080e4bb381e0c7bbe858d301a8fc8`
(alias `chugc-study-portal`)। এটি গোপন নয়, শুধু মিলিয়ে দেখার জন্য।

## একবারের কাজ: WLS-এর key Temp-এ বসানো

GitHub secret অন্য repo থেকে পড়া বা কপি করা যায় না, আর এই সহকারীর token-এ secret লেখার অনুমতি নেই।
তাই নিজের কম্পিউটারে WLS key-এর backup (`chugc-release.p12`) ও তার password দিয়ে নিচের কমান্ডগুলো চালাও।
এখানে `gh` হলো নিজের অ্যাকাউন্টে লগইন করা GitHub CLI।
**Password বা `.p12` ফাইল কখনো chat, Git বা ই-মেইলে দেবে না।**

### ১. শুধু `main`-এর জন্য `android-signing` environment

```sh
gh api -X PUT repos/numb-netizen/Temp/environments/android-signing --input - <<'JSON'
{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}
JSON
gh api -X POST repos/numb-netizen/Temp/environments/android-signing/deployment-branch-policies -f name=main -f type=branch
```

PowerShell-এ প্রথম কমান্ডটি এভাবে চালাও:

```powershell
'{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}' | gh api -X PUT repos/numb-netizen/Temp/environments/android-signing --input -
gh api -X POST repos/numb-netizen/Temp/environments/android-signing/deployment-branch-policies -f name=main -f type=branch
```

### ২. দুটি secret (WLS-এর মতো একই নাম ও মান)

Linux/macOS:

```sh
base64 -w0 "$HOME/chugc-android-signing/chugc-release.p12" | gh secret set ANDROID_SIGNING_KEYSTORE_BASE64 --repo numb-netizen/Temp --env android-signing
gh secret set ANDROID_SIGNING_PASSWORD --repo numb-netizen/Temp --env android-signing
```

Windows PowerShell:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\chugc-android-signing\chugc-release.p12")) | gh secret set ANDROID_SIGNING_KEYSTORE_BASE64 --repo numb-netizen/Temp --env android-signing
gh secret set ANDROID_SIGNING_PASSWORD --repo numb-netizen/Temp --env android-signing
```

দ্বিতীয় কমান্ড password চাইবে, আর টাইপ করার সময় password স্ক্রিনে দেখা যাবে না।
`.p12` অন্য ফোল্ডারে থাকলে পথটা বদলে নাও।

ওয়েবসাইট থেকেও করা যায়: Temp → Settings → Environments → New environment `android-signing`
→ Deployment branches-এ শুধু `main` → Add environment secret।

## Release চালানো

Actions → **Release signed Android app** → Run workflow → `main`।

- Workflow unsigned release APK বানায়, তারপর key দিয়ে sign করে।
- Certificate উপরের SHA-256-এর সাথে না মিললে, বা key না থাকলে, workflow থেমে যায়। Debug key দিয়ে বিকল্প কিছু বানায় না।
- সফল হলে `android-v1.4-beta` prerelease তৈরি হয়।

পরের সংস্করণের জন্য `android/app/build.gradle`-এ `versionCode`/`versionName` বাড়াও, আর workflow-এর
`VERSION_*`, `RELEASE_TAG`, `APK_FILE` মিলিয়ে নাও। **Key কখনো বদলাবে না।**
