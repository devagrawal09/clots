import ts from "typescript";
import type { Decl, Expr, Markup, Program, Stmt, Target } from "#rx/src/ast.ts";

type Element = Extract<Markup, { k: "el" }>;
type Component = Extract<Decl, { k: "component" }>;
type Effect = Extract<Decl, { k: "effect" }>;
export class ProjectionMap {
  values = new Map<object, ts.Node>();
  expressions = new Map<Expr, ts.Expression>();
  components = new Map<Component, ts.FunctionDeclaration>();
  actions = new Set<ts.FunctionDeclaration>();
  effects = new Map<Effect, ts.ArrowFunction>();
  sites = new Map<Element, ts.JsxOpeningLikeElement>();
  writes = new Map<Target, { setter: ts.CallExpression; indices: ts.Expression[] }>();
  locations = new Map<ts.Node, string>();

  private source: ts.SourceFile;
  private rx: string;
  private lines: number[];
  constructor(source: ts.SourceFile, program: Program, rx: string, lines: number[]) {
    this.source = source;
    this.rx = rx;
    this.lines = lines;
    this.block(program.decls, source.statements);
    if (program.view.length) this.markup(program.view, this.named(source.statements, "__view").initializer);
  }

  attribute(n: ts.JsxOpeningLikeElement, index: number) {
    return this.need(n.attributes.properties[index], ts.isJsxAttribute, "view attribute");
  }

  private mismatch(feature: string, n?: ts.Node): never {
    const line = n ? this.lines[this.source.getLineAndCharacterOfPosition(n.getStart(this.source)).line] : undefined;
    throw new Error(`${this.rx}${line ? `:${line}` : ""}: cannot type-check RX ${feature}`);
  }

  private unsupported(feature: string, n: ts.Node): never {
    const line = this.lines[this.source.getLineAndCharacterOfPosition(n.getStart(this.source)).line];
    throw new Error(`${this.rx}${line ? `:${line}` : ""}: unsupported ${feature}`);
  }

  private need<T extends ts.Node>(n: ts.Node | undefined, test: (n: ts.Node) => n is T, feature = "expression"): T {
    if (n && test(n)) return n;
    return this.mismatch(feature, n);
  }

  private named(nodes: readonly ts.Statement[], name: string) {
    for (const s of nodes) if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name) && d.name.text === name) return d;
    }
    return this.mismatch(`declaration ${name}`);
  }

  // projectModules reorders declarations. Match names inside each paired lexical block,
  // then pair expressions by structure, not by projected or original source line.
  private block(ds: Decl[], nodes: readonly ts.Statement[]) {
    // The pinned projection emits unnamed effects at the end of each lexical
    // block, in source order, with a leading const $i for every input.
    const effects = nodes.flatMap(n => {
      if (!ts.isExpressionStatement(n) || !ts.isCallExpression(n.expression)) return [];
      const f = n.expression.expression;
      return ts.isPropertyAccessExpression(f) && ts.isIdentifier(f.expression) &&
        f.expression.text === "__" && f.name.text === "effect" ? [n.expression] : [];
    });
    let nextEffect = 0;
    for (const d of ds) switch (d.k) {
      case "typedecl": {
        const t = nodes.find(s => (ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s)) && s.name.text === d.name);
        if (!t) this.mismatch(`type ${d.name}`);
        this.values.set(d, t);
        this.locations.set(t, `type ${d.name}`);
        break;
      }
      case "source": case "eq": {
        const n = this.named(nodes, d.name);
        this.locations.set(n, `${d.k === "source" ? "source initializer" : "memo"} ${d.name}`);
        this.values.set(d, n.name);
        const wrapper = this.need(n.initializer, ts.isCallExpression, `${d.k === "source" ? "source initializer" : "memo"} ${d.name}`);
        this.expr(d.k === "source" ? d.init : d.e, wrapper.arguments[0]);
        break;
      }
      case "component": case "fn": case "action": {
        const n = this.need(nodes.find(s => ts.isFunctionDeclaration(s) && s.name?.text === d.name), ts.isFunctionDeclaration);
        this.locations.set(n, `${d.k === "fn" ? "function" : d.k} ${d.name}`);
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
      case "effect": {
        const call = effects[nextEffect++];
        const apply = this.need(call?.arguments[0], ts.isArrowFunction, "effect");
        const body = this.need(apply.body, ts.isBlock, "effect").statements;
        this.effects.set(d, apply);
        this.values.set(d, call);
        this.locations.set(call, "effect");
        d.inputs.forEach((input, i) => {
          const decl = this.need(body[i], ts.isVariableStatement, `effect input $${i}`).declarationList.declarations[0];
          if (!ts.isIdentifier(decl.name) || decl.name.text !== `$${i}`) this.mismatch(`effect input $${i}`, decl);
          this.locations.set(decl, `effect input $${i}`);
          this.expr(input, decl.initializer);
        });
        this.stmts(d.body, body.slice(d.inputs.length));
        break;
      }
    }
    if (nextEffect !== effects.length) this.mismatch("effect", effects[nextEffect]);
  }

  private stmts(ss: Stmt[], nodes: readonly ts.Statement[]) {
    if (nodes.length !== ss.length) this.mismatch("statement block", nodes[0]);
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
        case "return": {
          const ret = this.need(n, ts.isReturnStatement, "return");
          this.locations.set(ret, "return value");
          if (s.e) this.expr(s.e, ret.expression);
          else if (ret.expression) this.mismatch("return", ret);
          break;
        }
        case "refresh": case "affects": {
          this.need(this.need(n, ts.isExpressionStatement, s.k).expression, ts.isVoidExpression, s.k);
          break;
        }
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
          const call = this.need(this.need(n, ts.isExpressionStatement, "write").expression, ts.isCallExpression, "write");
          this.locations.set(call, `${s.k === "optimistic" ? "optimistic write" : "write"} to ${s.target.name}`);
          this.target(s.target, this.need(call.expression, ts.isCallExpression));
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

  private target(t: Target, setter: ts.CallExpression) {
    let n = setter.arguments[0];
    this.values.set(t, n);
    const indices: ts.Expression[] = [];
    for (let i = t.path.length - 1; i >= 0; i--) {
      const p = t.path[i];
      if (typeof p === "string") {
        const member = this.need(n, ts.isPropertyAccessExpression, "write target");
        if (member.name.text !== p) this.mismatch(`write target ${t.name}`, member);
        n = member.expression;
      }
      else {
        const x = this.need(n, ts.isElementAccessExpression);
        this.expr(p, x.argumentExpression);
        indices.unshift(x.argumentExpression);
        n = x.expression;
      }
    }
    if (!ts.isIdentifier(n) || n.text !== t.name) this.mismatch(`write target ${t.name}`, n);
    this.writes.set(t, { setter, indices });
  }

  private expr(e: Expr, n: ts.Expression | undefined) {
    if (!n) this.mismatch("expression");
    n = unwrap(n);
    this.values.set(e, n);
    this.expressions.set(e, n);
    switch (e.k) {
      case "lit": {
        const value = e.v;
        if (typeof value === "number" ? !(ts.isNumericLiteral(n) && Number(n.text) === value)
          : typeof value === "string" ? !(ts.isStringLiteral(n) && n.text === value)
            : value === undefined ? !(ts.isIdentifier(n) && n.text === "undefined")
              : n.kind !== (value === true ? ts.SyntaxKind.TrueKeyword : value === false ? ts.SyntaxKind.FalseKeyword : ts.SyntaxKind.NullKeyword)) {
          this.mismatch("literal", n);
        }
        break;
      }
      case "id": if (!ts.isIdentifier(n) || n.text !== e.name) this.mismatch(`read of ${e.name}`, n); break;
      case "peek": case "latest": this.expr(e.e, n); break; // erased by the projection
      case "pending": case "throw": this.expr(e.e, this.need(n, ts.isCallExpression).arguments[0]); break;
      case "await": {
        if (ts.isAwaitExpression(n)) {
          if (e.init) this.unsupported("await-initial in an action or event handler", n);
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
        if (ts.isBlock(f.body)) this.mismatch("catch expression", f.body);
        this.expr(e.alt, f.body);
        break;
      }
      case "un": {
        const x = this.need(n, ts.isPrefixUnaryExpression);
        if (ts.tokenToString(x.operator) !== e.op) this.mismatch(`unary operator ${e.op}`, n);
        this.expr(e.e, x.operand);
        break;
      }
      case "bin": {
        const x = this.need(n, ts.isBinaryExpression);
        const op = e.op === "==" ? "===" : e.op === "!=" ? "!==" : e.op;
        if (ts.tokenToString(x.operatorToken.kind) !== op) this.mismatch(`binary operator ${e.op}`, n);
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
        if (es.length) {
          const { templateSpans } = this.need(n, ts.isTemplateExpression, "template string");
          if (templateSpans.length !== es.length) this.mismatch("template string", n);
          templateSpans.forEach((p, i) => this.expr(es[i], p.expression));
        } else this.need(n, ts.isNoSubstitutionTemplateLiteral, "template string");
        break;
      }
      case "member": {
        const x = this.need(n, ts.isPropertyAccessExpression, "field read");
        if (x.name.text !== e.p || !!x.questionDotToken !== !!e.opt) this.mismatch(`field read ${e.p}`, n);
        this.expr(e.o, x.expression);
        break;
      }
      case "index": {
        const x = this.need(projectedIndex(n), ts.isElementAccessExpression);
        if (!!x.questionDotToken !== !!e.opt) this.mismatch("index read", n);
        this.expr(e.o, x.expression); this.expr(e.i, x.argumentExpression);
        break;
      }
      case "call": {
        const x = this.need(n, ts.isCallExpression);
        if (x.arguments.length !== e.args.length) this.mismatch("call arguments", n);
        this.locations.set(n, e.f.k === "member" ? `call to ${e.f.p}` : e.f.k === "id" ? `call to ${e.f.name}` : "call");
        this.expr(e.f, x.expression);
        e.args.forEach((a, i) => this.expr(a, x.arguments[i]));
        break;
      }
      case "arr": {
        const xs = this.need(n, ts.isArrayLiteralExpression).elements;
        if (xs.length !== e.items.length) this.mismatch("list", n);
        e.items.forEach((v, i) => this.expr(v, xs[i]));
        break;
      }
      case "spread": this.expr(e.e, this.need(n, ts.isSpreadElement).expression); break;
      case "rec": {
        const ps = this.need(n, ts.isObjectLiteralExpression).properties;
        if (ps.length !== e.fields.length) this.mismatch("record", n);
        e.fields.forEach((f, i) => {
          if ("spread" in f) this.expr(f.spread, this.need(ps[i], ts.isSpreadAssignment, "record spread").expression);
          else {
            const prop = this.need(ps[i], ts.isPropertyAssignment, "record field");
            if (!ts.isStringLiteral(prop.name) || prop.name.text !== f.key) this.mismatch(`record field ${f.key}`, prop);
            this.expr(f.v, prop.initializer);
          }
        });
        break;
      }
      case "fn": {
        const a = this.need(n, ts.isArrowFunction);
        if (a.parameters.length !== e.params.length || a.parameters.some((p, i) => !ts.isIdentifier(p.name) || p.name.text !== e.params[i])) {
          this.mismatch("callback parameters", a);
        }
        if (e.stmts) this.stmts(e.stmts, this.need(a.body, ts.isBlock).statements);
        else {
          if (ts.isBlock(a.body)) this.mismatch("callback expression", a);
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
          if (open.tagName.getText(this.source) !== m.tag || open.attributes.properties.length !== m.attrs.length) {
            this.mismatch(`view <${m.tag}>`, open);
          }
          this.locations.set(open, `view <${m.tag}>`);
          this.sites.set(m, open);
          m.attrs.forEach((a, j) => {
            const attr = this.attribute(open, j);
            const name = attr.name.getText(this.source);
            if (name !== a.name) this.mismatch(`view attribute ${a.name}`, attr);
            this.locations.set(attr, `view attribute ${a.name}`);
            const init = attr.initializer;
            if (init || a.e.k !== "lit" || a.e.v !== true) {
              let v = this.need(init, ts.isJsxExpression).expression;
              if (a.name === "style" && v && ts.isCallExpression(v) && ["__.nativeStyle","__.nativeImageStyle"].includes(v.expression.getText(this.source))) {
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
          const item = this.need(f.parameters[0]?.name, ts.isIdentifier, "list row binding");
          if (f.parameters.length !== 1 || item.text !== m.name) this.mismatch(`list row binding ${m.name}`, f);
          this.values.set(m, item);
          if (ts.isBlock(f.body)) this.mismatch("list row view", f.body);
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
          if (ts.isBlock(arrow.body)) this.mismatch("error fallback", arrow.body);
          if (m.errName) this.values.set(m, arrow.parameters[0].name);
          this.markup(m.fallback, arrow.body);
          this.region(m.decls, m.body, jsx(next())!);
          break;
        }
      }
    }
    if (i !== xs.length) this.mismatch("view children", xs[i]);
  }
}

// The projection-only widening call carries the index expression's checked
// type. The authored index and its receiver/key still map structurally.
export function projectedIndex(n: ts.Expression): ts.ElementAccessExpression | undefined {
  const raw = unwrap(n);
  if (ts.isElementAccessExpression(raw)) return raw;
  if (ts.isCallExpression(raw) && raw.arguments.length === 1 &&
      ts.isPropertyAccessExpression(raw.expression) &&
      ts.isIdentifier(raw.expression.expression) && raw.expression.expression.text === "__" &&
      raw.expression.name.text === "unknownIndex") {
    const index = unwrap(raw.arguments[0]);
    if (ts.isElementAccessExpression(index)) return index;
  }
  return undefined;
}

export function unwrap(n: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(n)) n = n.expression;
  return n;
}
