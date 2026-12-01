/* Bangla phonetic engine. Copyright (C) 2026 chugc. GPL-3.0-or-later.
 *
 * Typing rules follow the phonetic conventions Bangladeshi users already know from Avro-style
 * keyboards (ami = আমি, kh = খ, T = ট, rr + consonant = reph, ` breaks a conjunct), but this is an
 * independent implementation: a longest-match tokenizer plus a small context-aware assembler. */
#include "engine.h"

#include <string.h>

typedef uint16_t u16;

enum kind { CONS, VOWEL, SYM, DIGIT, SPECIAL };
enum special { SP_NONE, SP_Y, SP_BIG_Y, SP_Z, SP_W, SP_R, SP_RR, SP_NG, SP_X, SP_KHANDA_TA,
               SP_CHANDRA, SP_VISARGA, SP_BREAK, SP_DOT, SP_DOTS2, SP_DOTS3 };
enum prev { P_START, P_VOWEL, P_CONS, P_OTHER, P_REPH };

struct token {
    const char *latin;
    unsigned char kind;
    unsigned char special;
    const u16 *bn;  /* consonant/symbol text, or the independent vowel */
    const u16 *kar; /* vowel sign used after a consonant (VOWEL only) */
};

#define T(l, k, s, b, v) {l, k, s, (const u16 *)(b), (const u16 *)(v)}
static const struct token tokens[] = {
    /* Vowels: independent form, then the sign used after a consonant. */
    T("rri", VOWEL, 0, u"ঋ", u"ৃ"),
    T("OI", VOWEL, 0, u"ঐ", u"ৈ"), T("OU", VOWEL, 0, u"ঔ", u"ৌ"),
    T("ee", VOWEL, 0, u"ঈ", u"ী"), T("oo", VOWEL, 0, u"উ", u"ু"),
    T("a", VOWEL, 0, u"আ", u"া"), T("i", VOWEL, 0, u"ই", u"ি"), T("I", VOWEL, 0, u"ঈ", u"ী"),
    T("u", VOWEL, 0, u"উ", u"ু"), T("U", VOWEL, 0, u"ঊ", u"ূ"), T("e", VOWEL, 0, u"এ", u"ে"),
    T("o", VOWEL, 0, u"অ", u""), T("O", VOWEL, 0, u"ও", u"ো"),
    /* Ready-made conjuncts that do not follow from the pair table. */
    T("kkh", CONS, 0, u"ক্ষ", 0), T("kSh", CONS, 0, u"ক্ষ", 0), T("ngh", CONS, 0, u"ঙ্ঘ", 0),
    T("gg", CONS, 0, u"জ্ঞ", 0), T("t``", SPECIAL, SP_KHANDA_TA, u"ৎ", 0),
    /* Consonants. */
    T("kh", CONS, 0, u"খ", 0), T("gh", CONS, 0, u"ঘ", 0), T("Ng", CONS, 0, u"ঙ", 0),
    T("ch", CONS, 0, u"ছ", 0), T("jh", CONS, 0, u"ঝ", 0), T("NG", CONS, 0, u"ঞ", 0),
    T("Th", CONS, 0, u"ঠ", 0), T("Dh", CONS, 0, u"ঢ", 0), T("th", CONS, 0, u"থ", 0),
    T("dh", CONS, 0, u"ধ", 0), T("ph", CONS, 0, u"ফ", 0), T("bh", CONS, 0, u"ভ", 0),
    T("Rh", CONS, 0, u"ঢ়", 0), T("sh", CONS, 0, u"শ", 0), T("Sh", CONS, 0, u"ষ", 0),
    T("rr", SPECIAL, SP_RR, u"র", 0), T("ng", SPECIAL, SP_NG, u"ং", 0),
    T("k", CONS, 0, u"ক", 0), T("g", CONS, 0, u"গ", 0), T("c", CONS, 0, u"চ", 0),
    T("j", CONS, 0, u"জ", 0), T("T", CONS, 0, u"ট", 0), T("D", CONS, 0, u"ড", 0),
    T("N", CONS, 0, u"ণ", 0), T("t", CONS, 0, u"ত", 0), T("d", CONS, 0, u"দ", 0),
    T("n", CONS, 0, u"ন", 0), T("p", CONS, 0, u"প", 0), T("f", CONS, 0, u"ফ", 0),
    T("b", CONS, 0, u"ব", 0), T("v", CONS, 0, u"ভ", 0), T("m", CONS, 0, u"ম", 0),
    T("z", CONS, 0, u"য", 0), T("R", CONS, 0, u"ড়", 0), T("l", CONS, 0, u"ল", 0),
    T("S", CONS, 0, u"শ", 0), T("s", CONS, 0, u"স", 0), T("h", CONS, 0, u"হ", 0),
    T("q", CONS, 0, u"ক", 0),
    T("r", SPECIAL, SP_R, u"র", 0), T("y", SPECIAL, SP_Y, u"য়", 0), T("Y", SPECIAL, SP_BIG_Y, u"য়", 0),
    T("Z", SPECIAL, SP_Z, u"য", 0), T("w", SPECIAL, SP_W, u"ও", 0), T("x", SPECIAL, SP_X, u"ক্স", 0),
    /* Signs and punctuation. */
    T("^", SPECIAL, SP_CHANDRA, u"ঁ", 0), T(":", SPECIAL, SP_VISARGA, u"ঃ", 0),
    T("`", SPECIAL, SP_BREAK, u"", 0),
    T("...", SPECIAL, SP_DOTS3, u"...", 0), T("..", SPECIAL, SP_DOTS2, u".", 0),
    T(".", SPECIAL, SP_DOT, u"।", 0), T("$", SYM, 0, u"৳", 0),
    T("0", DIGIT, 0, u"০", 0), T("1", DIGIT, 0, u"১", 0), T("2", DIGIT, 0, u"২", 0),
    T("3", DIGIT, 0, u"৩", 0), T("4", DIGIT, 0, u"৪", 0), T("5", DIGIT, 0, u"৫", 0),
    T("6", DIGIT, 0, u"৬", 0), T("7", DIGIT, 0, u"৭", 0), T("8", DIGIT, 0, u"৮", 0),
    T("9", DIGIT, 0, u"৯", 0),
};
#undef T
#define NTOKENS (sizeof tokens / sizeof tokens[0])

/* Consonant pairs that join into a conjunct (juktakkhor) when typed back to back.
 * র/য/ব-ফলা are handled by r, y/Z and w; anything not listed keeps its inherent vowel (kj = কজ). */
static const struct { u16 first; const u16 *seconds; } conjuncts[] = {
    {0x0995, u"কটতলষস"},       /* ক */
    {0x0997, u"ধনমলণ"},        /* গ */
    {0x0998, u"ন"},            /* ঘ */
    {0x0999, u"কখগঘম"},        /* ঙ */
    {0x099A, u"চছঞ"},          /* চ */
    {0x099C, u"জঝঞ"},          /* জ */
    {0x099E, u"চছজঝ"},         /* ঞ */
    {0x099F, u"টম"},           /* ট */
    {0x09A1, u"ড"},            /* ড */
    {0x09A3, u"টঠডঢণনম"},      /* ণ */
    {0x09A4, u"তথনম"},         /* ত */
    {0x09A6, u"গঘদধভম"},       /* দ */
    {0x09A7, u"নম"},           /* ধ */
    {0x09A8, u"টঠডতথদধনমস"},   /* ন */
    {0x09AA, u"টতনপলস"},       /* প */
    {0x09AB, u"ল"},            /* ফ */
    {0x09AC, u"জদধবল"},        /* ব */
    {0x09AD, u"ল"},            /* ভ */
    {0x09AE, u"থনপফবভমল"},     /* ম */
    {0x09B2, u"কগটডধপবভমল"},   /* ল */
    {0x09B6, u"চছতনমল"},       /* শ */
    {0x09B7, u"কটঠণপফম"},      /* ষ */
    {0x09B8, u"কখটতথনপফমল"},   /* স */
    {0x09B9, u"ণনমল"},         /* হ */
};

static int joins(u16 first, u16 second) {
    for (size_t i = 0; i < sizeof conjuncts / sizeof conjuncts[0]; i++) {
        if (conjuncts[i].first != first) continue;
        for (const u16 *s = conjuncts[i].seconds; *s; s++)
            if (*s == second) return 1;
        return 0;
    }
    return 0;
}

static const char *case_sensitive = "OIUDNRSTZY";

int bk_is_input_char(char c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
           c == '^' || c == ':' || c == '`' || c == '.' || c == '$';
}

/* Fold letters whose capital has no meaning (K = k) so only O I U D N R S T Z Y (and the G in
 * Ng/NG) stay case sensitive. */
static void fold(const char *in, char *out, size_t cap) {
    size_t n = 0;
    for (; in[n] && n + 1 < cap; n++) {
        char c = in[n];
        if (c >= 'A' && c <= 'Z' && !strchr(case_sensitive, c) && !(c == 'G' && n && in[n - 1] == 'N'))
            c = (char)(c - 'A' + 'a');
        out[n] = c;
    }
    out[n] = 0;
}

static const struct token *match(const char *s) {
    const struct token *best = 0;
    size_t best_len = 0;
    for (size_t i = 0; i < NTOKENS; i++) {
        size_t len = strlen(tokens[i].latin);
        if (len > best_len && strncmp(s, tokens[i].latin, len) == 0) { best = &tokens[i]; best_len = len; }
    }
    return best;
}

struct out {
    u16 *buf;
    size_t len, cap;
};

static void put(struct out *o, u16 c) {
    if (o->len < o->cap) o->buf[o->len++] = c;
}
static void puts16(struct out *o, const u16 *s) {
    while (s && *s) put(o, *s++);
}
static u16 first16(const u16 *s) { return s ? s[0] : 0; }
static u16 last16(const u16 *s) {
    u16 c = 0;
    while (s && *s) c = *s++;
    return c;
}

#define HASANTA 0x09CD
#define ZWJ 0x200D
#define NA 0x09A8
#define RA 0x09B0

size_t bk_transliterate(const char *latin, uint16_t *buf, size_t cap) {
    char s[BK_MAX_INPUT + 1];
    const struct token *toks[BK_MAX_INPUT + 1];
    size_t ntok = 0;
    fold(latin, s, sizeof s);
    /* Tokenize; an unknown character becomes a NULL token and is copied through as-is. */
    char literal[BK_MAX_INPUT + 1];
    for (size_t i = 0; s[i];) {
        const struct token *t = match(s + i);
        literal[ntok] = s[i];
        toks[ntok++] = t;
        i += t ? strlen(t->latin) : 1;
    }

    struct out o = {buf, 0, cap};
    enum prev prev = P_START;
    u16 last_cons = 0;     /* last consonant written, for conjunct decisions */
    size_t last_pos = 0;   /* where it was written, so ন can become ঙ/ঞ */
    int no_join = 0;       /* set by ` */
    int last_was_plain_r = 0;

    for (size_t i = 0; i < ntok; i++) {
        const struct token *t = toks[i];
        const struct token *next = i + 1 < ntok ? toks[i + 1] : 0;
        int next_is_vowel = next && next->kind == VOWEL;
        int after_cons = prev == P_CONS && !no_join;
        if (!t) { put(&o, (u16)(unsigned char)literal[i]); prev = P_OTHER; continue; }

        switch (t->kind) {
        case VOWEL:
            if (prev == P_CONS) puts16(&o, t->kar);
            else if (t->latin[0] == 'o' && !t->latin[1] && prev == P_VOWEL) puts16(&o, u"ও");
            else puts16(&o, t->bn);
            prev = P_VOWEL; no_join = 0; last_was_plain_r = 0;
            continue;
        case DIGIT: case SYM:
            puts16(&o, t->bn); prev = P_OTHER; no_join = 0;
            continue;
        case CONS: {
            u16 head = first16(t->bn);
            int nukta = t->bn[0] && t->bn[1] == 0x09BC;  /* ড় ঢ় never join: nRi = নড়ি */
            if (prev == P_REPH) {
                /* reph already carries its hasanta */
            } else if (after_cons && last_cons == NA && o.len && o.buf[last_pos] == NA &&
                       (head == 0x0995 || head == 0x0996 || head == 0x0997 || head == 0x0998)) {
                o.buf[last_pos] = 0x0999; put(&o, HASANTA);           /* nk = ঙ্ক */
            } else if (after_cons && last_cons == NA && o.len && o.buf[last_pos] == NA &&
                       (head == 0x099A || head == 0x099B || head == 0x099C || head == 0x099D)) {
                o.buf[last_pos] = 0x099E; put(&o, HASANTA);           /* nc = ঞ্চ */
            } else if (after_cons && !nukta && joins(last_cons, head)) {
                put(&o, HASANTA);
            }
            last_pos = o.len;
            puts16(&o, t->bn);
            last_cons = last16(t->bn); prev = P_CONS; no_join = 0; last_was_plain_r = 0;
            continue;
        }
        default: break;
        }

        switch (t->special) {
        case SP_R:
            if (after_cons) { put(&o, HASANTA); put(&o, RA); last_cons = RA; last_was_plain_r = 0; }  /* র-ফলা */
            else {
                if (prev == P_REPH) { /* rrr: keep going */ }
                last_pos = o.len; put(&o, RA); last_cons = RA; last_was_plain_r = 1;
            }
            prev = P_CONS; no_join = 0;
            break;
        case SP_RR:
            if (next && (next->kind == CONS || (next->kind == SPECIAL && next->special == SP_X))) {
                put(&o, RA); put(&o, HASANTA); prev = P_REPH;           /* reph: rrk = র্ক */
            } else {
                put(&o, RA); last_pos = o.len; put(&o, RA); prev = P_CONS;
            }
            last_cons = RA; no_join = 0; last_was_plain_r = 0;
            break;
        case SP_Y: case SP_Z:
            if (after_cons) {
                if (last_cons == RA && last_was_plain_r) put(&o, ZWJ);  /* র‍্যাব */
                put(&o, HASANTA); put(&o, 0x09AF);                      /* য-ফলা */
                last_cons = 0x09AF;
            } else if (t->special == SP_Z) {
                last_pos = o.len; put(&o, 0x09AF); last_cons = 0x09AF;
            } else {
                if (prev == P_START || prev == P_OTHER) puts16(&o, u"ই");  /* ya = ইয়া */
                last_pos = o.len; puts16(&o, u"য়"); last_cons = 0;
            }
            prev = P_CONS; no_join = 0; last_was_plain_r = 0;
            break;
        case SP_BIG_Y:
            last_pos = o.len; puts16(&o, u"য়"); last_cons = 0; prev = P_CONS; no_join = 0;
            break;
        case SP_W:
            if (after_cons) { put(&o, HASANTA); put(&o, 0x09AC); last_cons = 0; prev = P_CONS; } /* ব-ফলা */
            else if (next_is_vowel) { puts16(&o, u"ওয়"); last_cons = 0; prev = P_CONS; }       /* wa = ওয়া */
            else { puts16(&o, u"ও"); prev = P_VOWEL; }
            no_join = 0; last_was_plain_r = 0;
            break;
        case SP_NG:
            if (next_is_vowel) {                                         /* ngo = ঙ্গ */
                if (after_cons && joins(last_cons, 0x0999)) put(&o, HASANTA);
                last_pos = o.len; puts16(&o, u"ঙ্গ"); last_cons = 0x0997; prev = P_CONS;
            } else { puts16(&o, u"ং"); prev = P_OTHER; }
            no_join = 0; last_was_plain_r = 0;
            break;
        case SP_X:
            if (prev == P_START || prev == P_OTHER) puts16(&o, u"এ");   /* x = এক্স */
            else if (after_cons && joins(last_cons, 0x0995)) put(&o, HASANTA);
            last_pos = o.len; puts16(&o, u"ক্স"); last_cons = 0x09B8; prev = P_CONS; no_join = 0;
            break;
        case SP_KHANDA_TA:
            puts16(&o, t->bn); prev = P_OTHER; no_join = 0;
            break;
        case SP_CHANDRA:
            puts16(&o, t->bn); prev = P_OTHER;
            break;
        case SP_VISARGA:
            /* ঃ only inside a Bengali word; on its own ":" stays a colon (time, smileys). */
            if (prev == P_CONS || prev == P_VOWEL) puts16(&o, t->bn); else put(&o, ':');
            prev = P_OTHER;
            break;
        case SP_BREAK:
            no_join = 1;
            break;
        case SP_DOT: {
            int between_digits = i > 0 && toks[i - 1] && toks[i - 1]->kind == DIGIT && next && next->kind == DIGIT;
            if (between_digits) put(&o, '.'); else puts16(&o, t->bn);   /* ৩.৫ but আমি। */
            prev = P_OTHER;
            break;
        }
        case SP_DOTS2: case SP_DOTS3:
            puts16(&o, t->bn); prev = P_OTHER;
            break;
        default:
            break;
        }
    }
    return o.len;
}
