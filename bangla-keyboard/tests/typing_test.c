/* Simulates a text box and real key presses through the same typing code the Windows app uses
 * (key -> character -> word -> screen edits with backspaces), for every line of e2e-cases.txt.
 *   typing_test tests/e2e-cases.txt */
#include "../src/typing.h"

#include <stdio.h>
#include <string.h>

static uint16_t field[1024];
static size_t field_len;
static struct bk_typing word;
static int enabled = 1;

static void apply(struct bk_edit e) {
    if (e.erase > field_len) { fprintf(stderr, "erase past the start of the text\n"); e.erase = field_len; }
    field_len -= e.erase;
    for (size_t i = 0; i < e.count; i++) field[field_len++] = e.units[i];
}

/* US-layout key for an ASCII character, like a physical keyboard would send. */
static int us_key(char c, unsigned *vk, int *shift) {
    static const char *shifted = "!@#$%^&*()";
    *shift = 0;
    if (c >= 'a' && c <= 'z') { *vk = (unsigned)(c - 'a' + 'A'); return 1; }
    if (c >= 'A' && c <= 'Z') { *vk = (unsigned)c; *shift = 1; return 1; }
    if (c >= '0' && c <= '9') { *vk = (unsigned)c; return 1; }
    const char *p = strchr(shifted, c);
    if (p && c) { *vk = (unsigned)("1234567890"[p - shifted]); *shift = 1; return 1; }
    switch (c) {
    case ':': *vk = 0xBA; *shift = 1; return 1;
    case ';': *vk = 0xBA; return 1;
    case '.': *vk = 0xBE; return 1;
    case '`': *vk = 0xC0; return 1;
    case '?': *vk = 0xBF; *shift = 1; return 1;
    case ' ': *vk = 0x20; return 1;
    default: return 0;
    }
}

static void press(char key) {
    if (key == '|') { enabled = !enabled; bk_typing_reset(&word); return; }  /* F12 */
    if (key == '<') {                                                         /* Backspace */
        struct bk_edit e;
        if (enabled && bk_typing_backspace(&word, &e)) apply(e);
        else if (field_len) field_len--;
        return;
    }
    unsigned vk; int shift;
    if (!us_key(key, &vk, &shift)) { fprintf(stderr, "no key for '%c'\n", key); return; }
    char c = enabled ? bk_key_char(vk, shift) : 0;
    if (c) { apply(bk_typing_char(&word, c)); return; }
    bk_typing_reset(&word);   /* any other key ends the word and is typed as-is */
    field[field_len++] = (uint16_t)key;
}

static void to_utf8(char *out, size_t cap) {
    size_t o = 0;
    for (size_t i = 0; i < field_len && o + 4 < cap; i++) {
        unsigned c = field[i];
        if (c < 0x80) out[o++] = (char)c;
        else if (c < 0x800) { out[o++] = (char)(0xC0 | c >> 6); out[o++] = (char)(0x80 | (c & 0x3F)); }
        else { out[o++] = (char)(0xE0 | c >> 12); out[o++] = (char)(0x80 | ((c >> 6) & 0x3F)); out[o++] = (char)(0x80 | (c & 0x3F)); }
    }
    out[o] = 0;
}

int main(int argc, char **argv) {
    const char *path = argc > 1 ? argv[1] : "tests/e2e-cases.txt";
    FILE *f = fopen(path, "r");
    if (!f) { perror(path); return 2; }
    char line[512], got[4096];
    int total = 0, failed = 0;
    while (fgets(line, sizeof line, f)) {
        line[strcspn(line, "\r\n")] = 0;
        if (!line[0] || line[0] == '#') continue;
        char *tab = strchr(line, '\t');
        if (!tab) continue;
        *tab = 0;
        field_len = 0; enabled = 1; bk_typing_reset(&word);
        for (const char *p = line; *p; p++) press(*p);
        to_utf8(got, sizeof got);
        total++;
        if (strcmp(got, tab + 1)) { failed++; fprintf(stderr, "FAIL '%s': got %s, want %s\n", line, got, tab + 1); }
    }
    fclose(f);
    printf("%d typing cases, %d failed\n", total, failed);
    return failed ? 1 : 0;
}
