# Native Notes storage contract

Run as a non-root POSIX user with the pinned Blood source/compiler and RX:

```sh
node tests/native-disk/check.mjs
```

The test entry imports the real Notes API. The compiler emits the typed ABI
and actual host mailbox, and the check runs the existing Notes host.blood
in isolated, marked temporary HOME directories. It checks exact typed
replies and persistence across process restarts, read-only failure and byte
preservation, version-1 migration, damaged files, stale temporary files,
same-process damage/retry, 65,108-byte text, and queue drain at shutdown.
The Notes user interface is not tested by this storage probe: it still
requires a native-element port.
