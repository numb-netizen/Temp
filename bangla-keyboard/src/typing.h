/* Word-at-a-time typing state, independent of Windows so it can be tested anywhere.
 * The app feeds key presses in; each call says how to update the screen: erase `erase`
 * characters, then type `count` UTF-16 units from `units`.
 * Copyright (C) 2026 chugc. GPL-3.0-or-later. */
#ifndef BK_TYPING_H
#define BK_TYPING_H

#include "engine.h"

struct bk_typing {
    char latin[BK_MAX_INPUT + 1];
    size_t latin_len;
    uint16_t shown[BK_MAX_OUTPUT];
    size_t shown_len;
};

struct bk_edit {
    size_t erase;
    const uint16_t *units;
    size_t count;
};

/* Character for a key on the US layout (Windows virtual-key code), or 0 if the key is not
 * part of phonetic typing. Caps Lock is ignored on purpose: only Shift makes capitals. */
char bk_key_char(unsigned vk, int shift);

void bk_typing_reset(struct bk_typing *t);
/* Adds one typed character and returns the screen edit. */
struct bk_edit bk_typing_char(struct bk_typing *t, char c);
/* Backspace inside a word removes one Latin letter; returns 0 (and does nothing) when the word is
 * empty, so the real Backspace should go through. */
int bk_typing_backspace(struct bk_typing *t, struct bk_edit *edit);

#endif
