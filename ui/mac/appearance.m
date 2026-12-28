#import <AppKit/AppKit.h>
#include <stdint.h>

extern void clots_window_appearance_changed(uint64_t token);

@interface ClotsAppearanceWatch : NSObject
@property(nonatomic) uint64_t token;
@end

static char appearance_context;

@implementation ClotsAppearanceWatch
- (void)observeValueForKeyPath:(NSString *)keyPath
                     ofObject:(id)object
                       change:(NSDictionary<NSKeyValueChangeKey, id> *)change
                      context:(void *)context {
    if (context == &appearance_context) {
        clots_window_appearance_changed(self.token);
    } else {
        [super observeValueForKeyPath:keyPath ofObject:object change:change context:context];
    }
}
@end

void *clots_appearance_start(uint64_t token) {
    ClotsAppearanceWatch *observer = [ClotsAppearanceWatch new];
    if (!observer) return NULL;
    observer.token = token;
    // Initial notification also covers an appearance change during Window.open.
    [NSApplication.sharedApplication addObserver:observer forKeyPath:@"effectiveAppearance"
        options:NSKeyValueObservingOptionInitial context:&appearance_context];
    return (__bridge_retained void *)observer;
}

void clots_appearance_stop(void *handle) {
    ClotsAppearanceWatch *observer = (__bridge_transfer ClotsAppearanceWatch *)handle;
    if (!observer) return;
    [NSApplication.sharedApplication removeObserver:observer forKeyPath:@"effectiveAppearance"
        context:&appearance_context];
}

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
