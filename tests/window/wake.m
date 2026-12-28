#import <AppKit/AppKit.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

static dispatch_semaphore_t gate, burst, closed;

static void require(BOOL ok, const char *message) {
    if (!ok) {
        fprintf(stderr, "native wake check: %s\n", message);
        abort();
    }
}

static void wait_for(dispatch_semaphore_t sem) {
    require(dispatch_semaphore_wait(sem, dispatch_time(DISPATCH_TIME_NOW, 4 * NSEC_PER_SEC)) == 0,
        "timed out waiting for UI/worker handoff");
}

static NSWindow *window(void) {
    NSWindow *w = NSApp.keyWindow ?: NSApp.windows.firstObject;
    require(w != nil, "no native test window");
    return w;
}

static void key(NSWindow *w, NSString *text, unsigned short code) {
    NSEvent *event = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0
        timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:w.windowNumber context:nil
        characters:text charactersIgnoringModifiers:text isARepeat:NO keyCode:code];
    [NSApp postEvent:event atStart:NO];
}

uint32_t wake_probe_gate(uint32_t stage) {
    if (stage == 1) {
        gate = dispatch_semaphore_create(0); burst = dispatch_semaphore_create(0);
        closed = dispatch_semaphore_create(0);
    }
    // Let initial/previous native events settle; the window is now in its wait.
    if (stage < 2) usleep(300000);
    if (stage == 0) return 1;
    dispatch_async(dispatch_get_main_queue(), ^{
        if (stage == 2) key(window(), @"b", 11);
        dispatch_semaphore_signal(gate);
        wait_for(burst); // all 64 calls run before the runner gets control back
    });
    wait_for(gate);
    return 1;
}

uint32_t wake_probe_next(uint32_t stage) {
    if (stage == 0) {
        dispatch_semaphore_signal(burst);
        return 1;
    }
    if (stage == 1) {
        dispatch_async(dispatch_get_main_queue(), ^{
            NSWindow *w = window();
            [w makeKeyAndOrderFront:nil];
            key(w, @"\t", 48);
            key(w, @"a", 0);
        });
        return 1;
    }
    if (stage == 3) {
        if (closed) dispatch_semaphore_signal(closed);
        return 1;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
        NSWindow *w = window();
        NSString *old = w.appearance.name;
        NSString *next = [old isEqual:NSAppearanceNameDarkAqua] ? NSAppearanceNameAqua : NSAppearanceNameDarkAqua;
        // Change only this process's effective appearance, never system preferences.
        NSApp.appearance = [NSAppearance appearanceNamed:next];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 300 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
            require([w.appearance.name isEqual:next], "idle appearance change was not applied");
            [w performClose:nil];
        });
    });
    wait_for(closed);
    return 1;
}
