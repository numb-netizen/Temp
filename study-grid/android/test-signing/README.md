# Temporary test signing key

`studygrid-test.p12` (password `studygrid-test`, alias `studygrid-test`) signs the StudyGrid test builds.
It is **public on purpose** so CI can sign without secrets, and it keeps the signature the same between
test builds, so new test APKs install over old ones without losing data.

- Certificate SHA-256: `5fb0a38f665d2f4bb56dcd68134e5103aedf4b5d505dc605576c731444d668fd`
- Valid until 2056. Made with OpenSSL (RSA 3072, PKCS#12).

Because anyone can use this key, it proves nothing about who built an APK. Do not use it for Google Play.
Switching to a private key later means **one uninstall**: export a backup from Settings → Backup first,
install the new APK, then import the backup.
