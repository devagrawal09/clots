#import <AppKit/AppKit.h>
#include <stdint.h>

// The host sets each window's appearance explicitly. Ask the app, not the
// window, for the effective system appearance.
uint32_t clots_system_dark(void) {
    @autoreleasepool {
        NSAppearance *appearance = NSApplication.sharedApplication.effectiveAppearance;
        return [[appearance bestMatchFromAppearancesWithNames:
            @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]]
            isEqualToString:NSAppearanceNameDarkAqua] ? 1u : 0u;
    }
}
