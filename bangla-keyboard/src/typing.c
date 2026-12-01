/* Copyright (C) 2026 chugc. GPL-3.0-or-later. */
#include "typing.h"

#include <string.h>

char bk_key_char(unsigned vk, int shift) {
    if (vk >= 'A' && vk <= 'Z') return (char)(shift ? vk : vk - 'A' + 'a');
    if (vk >= '0' && vk <= '9') {
        if (!shift) return (char)vk;
        if (vk == '4') return '$';
        if (vk == '6') return '^';
        return 0;
    }
    if (vk == 0xBA && shift) return ':';  /* VK_OEM_1 (;:) */
    if (vk == 0xBE && !shift) return '.'; /* VK_OEM_PERIOD */
    if (vk == 0xC0 && !shift) return '`'; /* VK_OEM_3 (`~) */
    return 0;
}

void bk_typing_reset(struct bk_typing *t) {
    t->latin_len = 0;
    t->latin[0] = 0;
    t->shown_len = 0;
}

static struct bk_edit refresh(struct bk_typing *t) {
    static uint16_t out[BK_MAX_OUTPUT];
    size_t n = bk_transliterate(t->latin, out, BK_MAX_OUTPUT), same = 0;
    while (same < n && same < t->shown_len && out[same] == t->shown[same]) same++;
    struct bk_edit e = {t->shown_len - same, t->shown + same, n - same};
    memcpy(t->shown, out, n * sizeof out[0]);
    t->shown_len = n;
    return e;
}

struct bk_edit bk_typing_char(struct bk_typing *t, char c) {
    if (t->latin_len >= BK_MAX_INPUT) bk_typing_reset(t); /* very long word: keep it, start a new one */
    t->latin[t->latin_len++] = c;
    t->latin[t->latin_len] = 0;
    return refresh(t);
}

int bk_typing_backspace(struct bk_typing *t, struct bk_edit *edit) {
    if (!t->latin_len) return 0;
    t->latin[--t->latin_len] = 0;
    *edit = refresh(t);
    return 1;
}
