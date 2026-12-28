#include <stdint.h>

// Offscreen windows start light unless a check explicitly selects dark.
uint32_t clots_system_dark(void) { return 0; }

// The Linux offscreen host has no system-appearance observer.
void *clots_appearance_start(uint64_t token) { (void)token; return 0; }
void clots_appearance_stop(void *observer) { (void)observer; }
