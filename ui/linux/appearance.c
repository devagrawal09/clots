#include <stdint.h>

// Offscreen windows start light unless a check explicitly selects dark.
uint32_t clots_system_dark(void) { return 0; }
