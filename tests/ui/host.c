// Two pretend windows that remember what they were sent. The first can refuse a delivery, or take
// half of one and then refuse. Any other window goes to the real host.
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
  uint64_t id, parent;
  float x, y, w, h;
  uint32_t label_at, label_len, value_at, value_len, pos_in_set, set_size;
  uint8_t role, flags;
  uint16_t reserved;
  uint32_t pad;
} Node;
_Static_assert(sizeof(Node) == 64, "must match the A11yNode of the pinned Blood");

typedef struct { uint64_t id, content; } Record;
typedef struct {
  Record *records;
  size_t count, room;
  uint64_t focus, told, frame;
  int asked, unsure, repeated, unknown;
} Window;

static const uint64_t FIRST = 0xF000000000000000ull;
static const uint64_t SEED = 14695981039346656037ull;
static Window windows[2];
static uint32_t refusals[4];

static Window *window(uint64_t host) {
  return host == FIRST ? &windows[0] : host == FIRST + 1 ? &windows[1] : NULL;
}
static int refused(const Window *w, int step) {
  if (w != &windows[0] || refusals[step] == 0) return 0;
  refusals[step]--;
  return 1;
}
static uint64_t hash(uint64_t h, const void *data, uint64_t len) {
  const uint8_t *p = data;
  for (uint64_t i = 0; i < len; i++) h = (h ^ p[i]) * 1099511628211ull;
  return (h ^ len) * 1099511628211ull;
}
static Record *find(const Window *w, uint64_t id) {
  for (size_t i = 0; i < w->count; i++) if (w->records[i].id == id) return &w->records[i];
  return NULL;
}

extern uint64_t blood_ui_a11y_update(uint64_t, const void *, uint64_t, const uint64_t *, uint64_t,
  const uint8_t *, uint64_t, uint64_t, uint64_t);
uint64_t ui_checks_a11y_update(uint64_t host, const Node *nodes, uint64_t node_count,
  const uint64_t *removed, uint64_t removed_count, const uint8_t *text, uint64_t text_len,
  uint64_t focus, uint64_t focus_changed) {
  Window *w = window(host);
  if (!w) return blood_ui_a11y_update(host, nodes, node_count, removed, removed_count, text, text_len, focus, focus_changed);
  if (refused(w, 0)) { w->unsure = 1; return 0; }
  int half = refused(w, 1), dropped = 0;
  if (half) { removed_count = (removed_count + 1) / 2; node_count = (node_count + 1) / 2; }
  for (uint64_t i = 0; i < removed_count; i++) {
    Record *r = find(w, removed[i]);
    if (r) *r = w->records[--w->count];
    else if (!w->unsure) w->unknown = 1;
    // Like the real host: a removed control loses focus, even if it comes back in the same update.
    if (w->focus == removed[i]) { w->focus = 0; dropped = 1; }
  }
  for (uint64_t i = 0; i < node_count; i++) {
    const Node *n = &nodes[i];
    uint64_t content = hash(SEED, &n->parent, sizeof n->parent);
    content = hash(content, &n->x, 4 * sizeof n->x);
    content = hash(content, &n->pos_in_set, 2 * sizeof n->pos_in_set);
    content = hash(content, &n->role, 2);
    content = hash(content, text + n->label_at, n->label_len);
    content = hash(content, text + n->value_at, n->value_len);
    Record *r = find(w, n->id);
    if (!r) {
      if (w->count == w->room) {
        w->room = w->room ? w->room * 2 : 64;
        w->records = realloc(w->records, w->room * sizeof *w->records);
        if (!w->records) abort();
      }
      r = &w->records[w->count++];
    }
    *r = (Record){n->id, content};
  }
  if (half) { w->unsure = 1; return 0; }
  if (focus_changed) {
    if (w->asked && !w->unsure && !dropped && w->told == focus) w->repeated = 1;
    w->focus = w->told = focus;
    w->asked = 1;
  }
  w->unsure = 0;
  return 1;
}

static int ime_on, ime_marked, ime_off;
static uint32_t ime_blips;
extern uint64_t blood_ui_set_ime_cursor(uint64_t, const void *, uint64_t);
uint64_t ui_checks_set_ime_cursor(uint64_t host, const void *cursor, uint64_t count) {
  Window *w = window(host);
  if (!w) return blood_ui_set_ime_cursor(host, cursor, count);
  if (refused(w, 2)) return 0;
  if (w != &windows[0]) return 1;
  int on = ((const uint32_t *)cursor)[6] != 0;
  if (ime_on && !on) { ime_marked = 0; ime_off = 1; }
  if (!ime_on && on && ime_off) { ime_blips++; ime_off = 0; }
  ime_on = on;
  return 1;
}
// 0 the OS lost its mark, 1 the OS holds a mark, 2 does it, 3 off-on pairs since the last call, 4 new window
uint32_t ui_checks_ime(uint32_t op) {
  if (op == 4) { ime_on = ime_marked = ime_off = 0; ime_blips = 0; return 0; }
  if (op < 2) { ime_marked = op; return op; }
  if (op == 2) return ime_marked;
  uint32_t n = ime_blips; ime_blips = 0; ime_off = 0; return n;
}

extern uint64_t blood_ui_present_frame(uint64_t, const void *, uint64_t, const void *, uint64_t,
  const void *, uint64_t, const void *, uint64_t, const uint8_t *, uint64_t, const void *, uint64_t,
  const void *, uint64_t, const void *, uint64_t, uint64_t, uint64_t);
uint64_t ui_checks_present_frame(uint64_t host, const void *quads, uint64_t quad_count,
  const void *tris, uint64_t tri_count, const void *icons, uint64_t icon_count,
  const void *runs, uint64_t run_count, const uint8_t *text, uint64_t text_len,
  const void *strokes, uint64_t stroke_count, const void *images, uint64_t image_count,
  const void *clips, uint64_t clip_count, uint64_t flags, uint64_t sidebar) {
  Window *w = window(host);
  if (!w) return blood_ui_present_frame(host, quads, quad_count, tris, tri_count, icons, icon_count,
    runs, run_count, text, text_len, strokes, stroke_count, images, image_count, clips, clip_count,
    flags, sidebar);
  if (refused(w, 3)) return 0;
  uint64_t frame = hash(SEED, text, text_len);
  frame = hash(frame, &quad_count, sizeof quad_count);
  w->frame = hash(frame, &run_count, sizeof run_count);
  return 1;
}

// Refuse the next deliveries at one step: 0 all of accessibility, 1 half of it, 2 the text cursor,
// 3 the frame. Any other step refuses nothing.
uint32_t ui_checks_refuse(uint32_t step, uint32_t times) {
  memset(refusals, 0, sizeof refusals);
  if (step < 4) refusals[step] = times;
  return 0;
}

uint32_t ui_checks_reset(uint32_t which) {
  free(windows[which].records);
  windows[which] = (Window){0};
  return 0;
}

// 0 if both windows hold the same. Otherwise 1 the number of records, 2 a record, 3 the frame,
// 4 an update removed a record the window never had.
uint32_t ui_checks_differ(uint32_t frame) {
  const Window *a = &windows[0], *b = &windows[1];
  if (a->unknown) return 4;
  if (a->count != b->count) return 1;
  for (size_t i = 0; i < a->count; i++) {
    const Record *r = find(b, a->records[i].id);
    if (!r || r->content != a->records[i].content) return 2;
  }
  return frame && a->frame != b->frame ? 3 : 0;
}

// The window's focus is the focused control while the window has it, otherwise none, and it is not
// sent again without a reason. 0 right, 1 right and the control is hidden, 2 wrong, 3 sent again.
uint32_t ui_checks_focus(uint64_t id) {
  const Window *w = &windows[0];
  int has = id != 0 && find(w, id) != NULL;
  if (w->repeated) return 3;
  if (w->focus != (has ? id : 0)) return 2;
  return id != 0 && !has;
}

// These sinks are provided by the pretend windows even on a headless build.
// Without this the Linux test silently compares two empty host AX trees.
extern uint64_t blood_ui_capabilities(void);
uint64_t ui_checks_capabilities(void) {
  return blood_ui_capabilities() | 8192ull /* CAP_A11Y */ | 16384ull /* CAP_IME */;
}
