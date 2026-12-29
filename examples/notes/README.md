# Notebook (native UI port pending)

The Notes example keeps a typed API and a native Blood storage host. Its
older view source still uses HTML/DOM-style handlers, and is **not** a
supported build target on the native-element branch. Do not run it as an app
until the view has been ported to the native primitives.

The actual storage implementation remains in use by
[the native disk check](../../tests/native-disk/README.md). That runner
uses isolated temporary HOME directories and checks the real typed host,
not the obsolete view or a browser recording.
