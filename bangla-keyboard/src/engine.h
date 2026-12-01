/* Bangla phonetic engine: turns one Latin word ("ami") into Bengali ("আমি").
 * Pure C, no platform code, so the same file is unit-tested on Linux and used by the Windows app.
 * Copyright (C) 2026 chugc. GPL-3.0-or-later. */
#ifndef BK_ENGINE_H
#define BK_ENGINE_H

#include <stddef.h>
#include <stdint.h>

/* Longest Latin word the app keeps before it commits and starts a new one. */
#define BK_MAX_INPUT 64
/* Enough room for the worst case expansion (every input char -> 3 UTF-16 units). */
#define BK_MAX_OUTPUT (BK_MAX_INPUT * 4)

/* Characters the keyboard app intercepts while Bangla mode is on. Everything else ends the word. */
int bk_is_input_char(char c);

/* Transliterate `latin` (ASCII, at most BK_MAX_INPUT chars) into UTF-16 `out`.
 * Returns the number of UTF-16 code units written (never more than `cap`). */
size_t bk_transliterate(const char *latin, uint16_t *out, size_t cap);

#endif
