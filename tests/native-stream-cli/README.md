# Public standing-stream CLI acceptance

The existing public command gains an optional **explicit** `--network` flag only for checked standing-stream applications. A regular non-network stream app, after the feature is enabled, uses the same command as other apps:

```sh
node scripts/build-app.mjs tests/native-stream-worker/app.rx /tmp/clots-stream-app
/tmp/clots-stream-app/app check settle tree
```

An authored app requests network capability with a one-line `host-capabilities.json` next to the entry, `{"network":true}`. This is an author requirement, not approval. The caller must explicitly opt in:

```sh
node scripts/build-app.mjs examples/opencode/app.rx /tmp/clots-opencode --network
/tmp/clots-opencode/app
```

OpenCode accepts only a numeric loopback origin entered explicitly in its UI; this command does not contact any server during compilation or silently add network capability to other apps. The launcher will use actual native stream/ordinary host workers. No HTTP polling or browser. User must explicitly choose Connect. `--print` remains source-only; to inspect the **actual launch implementation** for OpenCode, run `node scripts/build-app.mjs examples/opencode/app.rx --print --network`. It doesn't need a Blood compiler or run an app, and shows generated typed producer signatures plus worker, not a direct-App-only source variant. It can run before authoring host.blood.

Capability validation: no implicit network grant; checked stream + exact manifest network:true + caller flag jointly grant Net/Poll/HTTP provider/dependency. Missing flag with declared network requirement is named refusal before source publication or native build: "network capability required; pass --network". Unknown/malformed manifest and flag without matching requirement are named refusal. Ordinary apps cannot use --network. No arbitrary package dependencies or other capability keys from manifest. Blood remains authoritative for undeclared transitive needs (compiler must fail, not secretly grant them).

The preceding tests-first commit preserves `--current` green and the future `--enabled` red on the disabled CLI. This implementation enables the source route after direct and generic native worker proofs. Run `node --conditions=browser tests/native-stream-cli/check.mjs --enabled`; ordinary Todo printed bytes are exact. Native builds must still validate both local worker and network app via public command before describing the app as runnable. No hidden helper needed in the user launch workflow.
