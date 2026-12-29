# Compiler feature admission contract

Run node tests/compiler-admission/check.mjs with the pinned frontend.
45 independently authored virtual RX sources check actual upstream
loadModules/checkModules before the actual Clots readPlan and generate.
The cases state the expected refusal stage and diagnostic, or require
successful checked generation. They include nearby supported controls
instead of treating a failure to parse as a valid native refusal.

Pinned run: 12 supported generation cases, 29 upstream-accepted Clots
named refusals, four earlier upstream refusals, zero unexpected outcomes.
Recursive components, indirect/higher-order calls, synchronous host calls,
invalid host value shapes, alias/declaration failures, untyped or dynamic
features and unsupported native constructs are included. Generic but
exact existing diagnostic wording is preserved rather than claiming a
friendly category. Context provision/read/write is not independently
isolated; some source declarations are rejected earlier. Generated
positive cases are not native execution. No contested unchecked-index
type policy is asserted.

The runner prints the exact authored source and each outcome. It fails
closed on an unexpected admission/refusal or mismatch.
