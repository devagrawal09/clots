// The pinned RX checker distinguishes action bodies and identifies held writes.
import { inferredAction, runFindings, triggerText, type Trigger } from "#rx/src/infer.ts";
import type { Stmt } from "#rx/src/ast.ts";

export type ActionInference = { trigger: Trigger | null; why: string | null; held: string[] };

export function actionInference(stmts: Stmt[]): ActionInference {
  const trigger = inferredAction(stmts);
  if (!trigger) return { trigger, why: null, held: [] };
  const held = runFindings(stmts, true, [], true).filter(f => f.code === "HELD_WRITE").map(f => f.name);
  return { trigger, why: triggerText(trigger), held };
}
