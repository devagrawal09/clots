import ts from "typescript";
import type { Decl, Expr, Markup, Program, Stmt, Target } from "#rx/src/ast.ts";

type Element = Extract<Markup, { k: "el" }>;
type Component = Extract<Decl, { k: "component" }>;
export class ProjectionMap {
  values = new Map<object, ts.Node>();
  expressions = new Map<Expr, ts.Expression>();
  components = new Map<Component, ts.FunctionDeclaration>();
  actions = new Set<ts.FunctionDeclaration>();
  sites = new Map<Element, ts.JsxOpeningLikeElement>();

  private source: ts.SourceFile;
  constructor(source: ts.SourceFile, program: Program) {
    this.source = source;
    this.block(program.decls, source.statements);
    if (program.view.length) this.markup(program.view, this.named(source.statements, "__view").initializer);
  }

  attribute(n: ts.JsxOpeningLikeElement, index: number) {
    return this.need(n.attributes.properties[index], ts.isJsxAttribute);
  }

  private need<T extends ts.Node>(n: ts.Node | undefined, test: (n: ts.Node) => n is T): T {
    if (n && test(n)) return n;
    throw new Error(`rx-projection-mismatch: ${n?.getText(this.source) ?? "missing node"}`);
  }

  private named(nodes: readonly ts.Statement[], name: string) {
    for (const s of nodes) if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name) && d.name.text === name) return d;
    }
    throw new Error(`rx-projection-mismatch: missing ${name}`);
  }

  // projectModules reorders declarations. Match names inside each paired lexical block,
  // then pair expressions by structure, not by projected or original source line.
  private block(ds: Decl[], nodes: readonly ts.Statement[]) {
    for (const d of ds) switch (d.k) {
      case "typedecl": {
        const t = nodes.find(s => (ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s)) && s.name.text === d.name);
        if (t) this.values.set(d, t);
        break;
      }
      case "source": case "eq": {
        const n = this.named(nodes, d.name);
        this.values.set(d, n.name);
        const wrapper = this.need(n.initializer, ts.isCallExpression);
        this.expr(d.k === "source" ? d.init : d.e, wrapper.arguments[0]);
        break;
      }
      case "component": case "fn": case "action": {
        const n = this.need(nodes.find(s => ts.isFunctionDeclaration(s) && s.name?.text === d.name), ts.isFunctionDeclaration);
        const body = this.need(n.body, ts.isBlock).statements;
        if (d.k === "action") {
          this.values.set(d, n.name!);
          this.actions.add(n);
          this.stmts(d.body, body);
        } else {
          const ret = this.need(body.at(-1), ts.isReturnStatement).expression;
          this.block(d.decls, body);
          if (d.k === "component") {
            this.components.set(d, n);
            this.values.set(d, n.parameters[0].name);
            this.markup(d.view, ret);
          } else {
            this.values.set(d, n.name!);
            d.params.forEach((p, i) => this.values.set(p, n.parameters[i].name));
            this.expr(d.tail, ret);
          }
        }
        break;
      }
    }
  }

  private stmts(ss: Stmt[], nodes: readonly ts.Statement[]) {
    ss.forEach((s, i) => {
      const n = nodes[i];
      switch (s.k) {
        case "let": {
          const d = this.need(n, ts.isVariableStatement).declarationList.declarations[0];
          this.values.set(s, d.name);
          this.expr(s.e, d.initializer);
          break;
        }
        case "expr": this.expr(s.e, this.need(n, ts.isExpressionStatement).expression); break;
        case "throw": this.expr(s.e, this.need(n, ts.isThrowStatement).expression); break;
        case "return": if (s.e) this.expr(s.e, this.need(n, ts.isReturnStatement).expression); break;
        case "sif": {
          const x = this.need(n, ts.isIfStatement);
          this.expr(s.c, x.expression);
          this.stmts(s.t, this.need(x.thenStatement, ts.isBlock).statements);
          this.stmts(s.f, this.need(x.elseStatement, ts.isBlock).statements);
          break;
        }
        case "action": {
          const v = this.need(this.need(n, ts.isExpressionStatement).expression, ts.isVoidExpression);
          const call = this.need(v.expression, ts.isCallExpression);
          this.stmts(s.body, this.need(this.need(unwrap(call.expression), ts.isArrowFunction).body, ts.isBlock).statements);
          break;
        }
        case "write": case "optimistic": {
          const call = this.need(this.need(n, ts.isExpressionStatement).expression, ts.isCallExpression);
          this.target(s.target, this.need(call.expression, ts.isCallExpression).arguments[0]);
          this.expr(s.e, call.arguments[0]);
          break;
        }
        case "try": {
          const x = this.need(n, ts.isTryStatement);
          this.stmts(s.body, x.tryBlock.statements);
          if (s.handler) {
            const h = this.need(x.catchClause, ts.isCatchClause).block.statements;
            if (s.catchName) this.values.set(s, this.named(h, s.catchName).name);
            this.stmts(s.handler, h.slice(s.catchName ? 1 : 0));
          }
          if (s.fin) this.stmts(s.fin, this.need(x.finallyBlock, ts.isBlock).statements);
          break;
        }
      }
    });
  }

  private target(t: Target, n: ts.Expression) {
    this.values.set(t, n);
    for (let i = t.path.length - 1; i >= 0; i--) {
      const p = t.path[i];
      if (typeof p === "string") n = this.need(n, ts.isPropertyAccessExpression).expression;
      else {
        const x = this.need(n, ts.isElementAccessExpression);
        this.expr(p, x.argumentExpression);
        n = x.expression;
      }
    }
  }

  private expr(e: Expr, n: ts.Expression | undefined) {
    if (!n) throw new Error(`rx-projection-mismatch: missing ${e.k} expression`);
    n = unwrap(n);
    this.values.set(e, n);
    this.expressions.set(e, n);
    switch (e.k) {
      case "lit": case "id": break;
      case "peek": case "latest": this.expr(e.e, n); break; // erased by the projection
      case "pending": case "throw": this.expr(e.e, this.need(n, ts.isCallExpression).arguments[0]); break;
      case "await": {
        if (ts.isAwaitExpression(n)) {
          if (e.init) throw new Error("unsupported imperative-await-initial");
          this.expr(e.e, n.expression);
          break;
        }
        let x = this.need(n, ts.isCallExpression);
        if (e.init) {
          this.expr(e.init, x.arguments[1]);
          x = this.need(x.arguments[0], ts.isCallExpression);
        }
        this.expr(e.e, x.arguments[0]);
        break;
      }
      case "catch": {
        const x = this.need(n, ts.isCallExpression);
        this.expr(e.e, x.arguments[0]);
        const f = this.need(x.arguments[1], ts.isArrowFunction);
        if (ts.isBlock(f.body)) throw new Error("rx-projection-mismatch: block in catch expression");
        this.expr(e.alt, f.body);
        break;
      }
      case "un": this.expr(e.e, this.need(n, ts.isPrefixUnaryExpression).operand); break;
      case "bin": {
        const x = this.need(n, ts.isBinaryExpression);
        this.expr(e.l, x.left); this.expr(e.r, x.right);
        break;
      }
      case "if": {
        const x = this.need(n, ts.isConditionalExpression);
        this.expr(e.c, x.condition); this.expr(e.t, x.whenTrue); this.expr(e.f, x.whenFalse);
        break;
      }
      case "tpl": {
        const es = e.parts.filter(p => typeof p !== "string");
        if (es.length) this.need(n, ts.isTemplateExpression).templateSpans.forEach((p, i) => this.expr(es[i], p.expression));
        break;
      }
      case "member": this.expr(e.o, this.need(n, ts.isPropertyAccessExpression).expression); break;
      case "index": {
        const x = this.need(n, ts.isElementAccessExpression);
        this.expr(e.o, x.expression); this.expr(e.i, x.argumentExpression);
        break;
      }
      case "call": {
        const x = this.need(n, ts.isCallExpression);
        this.expr(e.f, x.expression);
        e.args.forEach((a, i) => this.expr(a, x.arguments[i]));
        break;
      }
      case "arr": {
        const xs = this.need(n, ts.isArrayLiteralExpression).elements;
        e.items.forEach((v, i) => this.expr(v, xs[i]));
        break;
      }
      case "spread": this.expr(e.e, this.need(n, ts.isSpreadElement).expression); break;
      case "rec": {
        const ps = this.need(n, ts.isObjectLiteralExpression).properties;
        e.fields.forEach((f, i) => "spread" in f
          ? this.expr(f.spread, this.need(ps[i], ts.isSpreadAssignment).expression)
          : this.expr(f.v, this.need(ps[i], ts.isPropertyAssignment).initializer));
        break;
      }
      case "fn": {
        const a = this.need(n, ts.isArrowFunction);
        if (e.stmts) this.stmts(e.stmts, this.need(a.body, ts.isBlock).statements);
        else {
          if (ts.isBlock(a.body)) throw new Error("rx-projection-mismatch: block in expression-bodied closure");
          this.expr(e.body, a.body);
        }
        break;
      }
    }
  }

  private markup(ms: Markup[], n: ts.Expression | undefined) {
    if (ms.length) this.children(ms, this.need(n && unwrap(n), ts.isJsxFragment).children);
  }

  private region(ds: Decl[], ms: Markup[], n: ts.Expression) {
    if (!ds.length) return this.markup(ms, n);
    const call = this.need(unwrap(n), ts.isCallExpression);
    const arrow = this.need(unwrap(call.expression), ts.isArrowFunction);
    const body = this.need(arrow.body, ts.isBlock).statements;
    this.block(ds, body);
    this.markup(ms, this.need(body.at(-1), ts.isReturnStatement).expression);
  }

  private children(ms: Markup[], nodes: readonly ts.JsxChild[]) {
    const xs = nodes.filter(n => !ts.isJsxText(n)); // all RX text is projected as { "..." }
    let i = 0;
    const next = () => xs[i++];
    const jsx = (n: ts.JsxChild) => this.need(n, ts.isJsxExpression).expression;
    for (const m of ms) {
      const n = next();
      switch (m.k) {
        case "text": break;
        case "read": this.expr(m.e, this.need(n, ts.isJsxExpression).expression); break;
        case "el": {
          if (!m.tag) { this.children(m.children, this.need(n, ts.isJsxFragment).children); break; }
          const open = ts.isJsxElement(n) ? n.openingElement : this.need(n, ts.isJsxSelfClosingElement);
          this.sites.set(m, open);
          m.attrs.forEach((a, j) => {
            const init = this.need(open.attributes.properties[j], ts.isJsxAttribute).initializer;
            if (init || a.e.k !== "lit" || a.e.v !== true) {
              let v = this.need(init, ts.isJsxExpression).expression;
              if (a.name === "style" && this.attribute(open, j).name.getText(this.source) === "data-clots-style") {
                v = this.need(v, ts.isCallExpression).arguments[0];
              }
              this.expr(a.e, v);
            }
            // Bare boolean attributes have no TS expression; their literal type is known.
            else this.values.set(a.e, open.attributes.properties[j]);
          });
          if (ts.isJsxElement(n)) this.children(m.children, n.children);
          break;
        }
        case "mif": {
          const x = this.need(this.need(n, ts.isJsxExpression).expression, ts.isConditionalExpression);
          this.expr(m.c, x.condition);
          this.region(m.tDecls, m.t, x.whenTrue); this.region(m.fDecls, m.f, x.whenFalse);
          break;
        }
        case "mfor": {
          const x = this.need(this.need(n, ts.isJsxExpression).expression, ts.isCallExpression);
          this.expr(m.xs, x.arguments[0]);
          const f = this.need(x.arguments[1], ts.isArrowFunction);
          this.values.set(m, f.parameters[0].name);
          if (ts.isBlock(f.body)) throw new Error("rx-projection-mismatch: block in each");
          this.region(m.decls, m.body, f.body);
          break;
        }
        case "loading": {
          let fallback = jsx(n);
          if (m.on) {
            this.expr(m.on, this.need(fallback, ts.isVoidExpression).expression);
            fallback = jsx(next());
          }
          this.markup(m.fallback, fallback);
          this.region(m.decls, m.body, jsx(next())!);
          break;
        }
        case "errored": {
          const call = this.need(jsx(n), ts.isCallExpression);
          const arrow = this.need(unwrap(call.expression), ts.isArrowFunction);
          if (ts.isBlock(arrow.body)) throw new Error("rx-projection-mismatch: block in error fallback");
          if (m.errName) this.values.set(m, arrow.parameters[0].name);
          this.markup(m.fallback, arrow.body);
          this.region(m.decls, m.body, jsx(next())!);
          break;
        }
      }
    }
    if (i !== xs.length) throw new Error("rx-projection-mismatch: markup children");
  }
}

export function unwrap(n: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(n)) n = n.expression;
  return n;
}
