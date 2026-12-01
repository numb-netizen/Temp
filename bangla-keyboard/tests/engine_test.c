/* Engine tests: every line of vectors.txt is "latin<TAB>expected Bengali".
 *   engine_test tests/vectors.txt      run the vectors
 *   engine_test -t ami amar            print transliterations (for trying words by hand) */
#include "../src/engine.h"

#include <stdio.h>
#include <string.h>

static void to_utf8(const uint16_t *s, size_t n, char *out, size_t cap) {
    size_t o = 0;
    for (size_t i = 0; i < n && o + 4 < cap; i++) {
        unsigned c = s[i];
        if (c < 0x80) out[o++] = (char)c;
        else if (c < 0x800) { out[o++] = (char)(0xC0 | c >> 6); out[o++] = (char)(0x80 | (c & 0x3F)); }
        else { out[o++] = (char)(0xE0 | c >> 12); out[o++] = (char)(0x80 | ((c >> 6) & 0x3F)); out[o++] = (char)(0x80 | (c & 0x3F)); }
    }
    out[o] = 0;
}

static void convert(const char *latin, char *out, size_t cap) {
    uint16_t buf[BK_MAX_OUTPUT];
    size_t n = bk_transliterate(latin, buf, BK_MAX_OUTPUT);
    to_utf8(buf, n, out, cap);
}

int main(int argc, char **argv) {
    char out[BK_MAX_OUTPUT * 4];
    if (argc > 1 && strcmp(argv[1], "-t") == 0) {
        for (int i = 2; i < argc; i++) { convert(argv[i], out, sizeof out); printf("%s\t%s\n", argv[i], out); }
        return 0;
    }
    const char *path = argc > 1 ? argv[1] : "tests/vectors.txt";
    FILE *f = fopen(path, "r");
    if (!f) { perror(path); return 2; }
    char line[512];
    int total = 0, failed = 0, lineno = 0;
    while (fgets(line, sizeof line, f)) {
        lineno++;
        line[strcspn(line, "\r\n")] = 0;
        if (!line[0] || line[0] == '#') continue;
        char *tab = strchr(line, '\t');
        if (!tab) { fprintf(stderr, "%s:%d: missing tab\n", path, lineno); failed++; continue; }
        *tab = 0;
        const char *latin = line, *want = tab + 1;
        for (const char *p = latin; *p; p++)
            if (!bk_is_input_char(*p)) { fprintf(stderr, "%s:%d: '%c' is never sent to the engine\n", path, lineno, *p); failed++; }
        convert(latin, out, sizeof out);
        total++;
        if (strcmp(out, want) != 0) { failed++; fprintf(stderr, "FAIL %s: got %s, want %s\n", latin, out, want); }
    }
    fclose(f);
    /* Overlong input must stay inside the buffers. */
    char longword[BK_MAX_INPUT + 1];
    memset(longword, 'k', BK_MAX_INPUT); longword[BK_MAX_INPUT] = 0;
    uint16_t small[3];
    if (bk_transliterate(longword, small, 3) != 3) { failed++; fprintf(stderr, "FAIL output cap\n"); }
    printf("%d vectors, %d failed\n", total, failed);
    return failed ? 1 : 0;
}
