#import <AppKit/AppKit.h>
static NSView<NSTextInputClient> *find(NSView *v) {
  if ([v conformsToProtocol:@protocol(NSTextInputClient)]) return (id)v;
  for (NSView *c in v.subviews) { id f = find(c); if (f) return f; }
  return nil;
}
static NSView<NSTextInputClient> *view(void) { for (NSWindow *w in NSApp.windows) { if (!w.isVisible) continue; id f = find(w.contentView); if (f) return f; } return nil; }
uint32_t probe_mark(uint32_t n) {
  NSString *s = n == 0 ? @"" : n == 1 ? @"に" : @"にほ";
  [view() setMarkedText:s selectedRange:NSMakeRange(s.length, 0) replacementRange:NSMakeRange(NSNotFound, 0)]; return view() != nil;
}
uint32_t probe_choose(uint32_t n) { (void)n; [view() insertText:@"日本" replacementRange:NSMakeRange(NSNotFound, 0)]; return 1; }
uint32_t probe_marked(uint32_t n) { (void)n; return [view() hasMarkedText]; }
