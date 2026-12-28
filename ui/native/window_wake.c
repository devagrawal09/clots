#include <pthread.h>
#include <stdint.h>
#include <stdlib.h>

// Public ui.WindowHost.post_event C ABI, from the pinned Blood host.
extern uint64_t blood_ui_post_event(uint64_t host, uint64_t kind, uint64_t mods, int64_t a, int64_t b);
extern void *clots_appearance_start(uint64_t token);
extern void clots_appearance_stop(void *observer);

enum { APP_PENDING = 1, APPEARANCE_PENDING = 2 };

typedef struct WakeEntry {
    struct WakeEntry *next;
    uint64_t token, host;
    uint32_t kind, pending;
    void *observer;
} WakeEntry;

// Workers only hold an integer generation, never a pointer or a platform
// object. Removal is serialized with posting, before the host is closed.
static pthread_mutex_t wake_lock = PTHREAD_MUTEX_INITIALIZER;
static WakeEntry *wakes;
static uint64_t last_token;

static WakeEntry *wake_find(uint64_t token) {
    for (WakeEntry *w = wakes; w; w = w->next) {
        if (w->token == token) return w;
    }
    return NULL;
}

static uint32_t wake_post(uint64_t token, uint32_t flag) {
    pthread_mutex_lock(&wake_lock);
    WakeEntry *w = wake_find(token);
    uint32_t found = w != NULL;
    if (w && !(w->pending & flag)) {
        w->pending |= flag;
        // If the host inbox is full, no new message is required: the runner
        // checks the latch after every nonempty batch, not just this event.
        // A check runner has no native event loop; it consumes only the latch.
        if (w->kind) (void)blood_ui_post_event(w->host, w->kind, 0, 0, 0);
    }
    pthread_mutex_unlock(&wake_lock);
    return found;
}

uint64_t clots_window_wake_attach(uint64_t host, uint32_t kind) {
    if (!host) return 0;
    WakeEntry *w = calloc(1, sizeof *w);
    if (!w) return 0;
    pthread_mutex_lock(&wake_lock);
    if (last_token == UINT64_MAX) {
        pthread_mutex_unlock(&wake_lock);
        free(w);
        return 0;
    }
    w->token = ++last_token;
    w->host = host;
    w->kind = kind;
    w->next = wakes;
    wakes = w;
    pthread_mutex_unlock(&wake_lock);
    if (kind) w->observer = clots_appearance_start(w->token);
    return w->token;
}

void clots_window_wake_detach(uint64_t token) {
    pthread_mutex_lock(&wake_lock);
    WakeEntry **link = &wakes;
    while (*link && (*link)->token != token) link = &(*link)->next;
    WakeEntry *w = *link;
    if (w) *link = w->next;
    pthread_mutex_unlock(&wake_lock);
    if (w) {
        if (w->observer) clots_appearance_stop(w->observer);
        free(w);
    }
}

uint32_t clots_window_wake_post(uint64_t token) { return wake_post(token, APP_PENDING); }
void clots_window_appearance_changed(uint64_t token) { (void)wake_post(token, APPEARANCE_PENDING); }

uint32_t clots_window_wake_take(uint64_t token, uint32_t mask) {
    pthread_mutex_lock(&wake_lock);
    WakeEntry *w = wake_find(token);
    uint32_t taken = 0;
    if (w) {
        taken = w->pending & mask;
        w->pending &= ~mask;
    }
    pthread_mutex_unlock(&wake_lock);
    return taken;
}
