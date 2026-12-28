import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { serve } from "./web.mjs";

const args = process.argv.slice(2);
const write = args.includes("--write");
const mutate = args.includes("--mutate");
const folder = resolve(args.find(arg => !arg.startsWith("--")) ?? import.meta.dirname);
const hosted = folder === import.meta.dirname;
assert(!mutate || (hosted && !write), "run the wrong-reply check against the checked-in Issues recording");
const { exercise } = await import(pathToFileURL(join(folder, "scenario.mjs")));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
let server;
try {
  server = await serve(folder, hosted);
  const page = await browser.newPage({
    baseURL: server.url, viewport: { width: 480, height: 300 }, colorScheme: "light",
  });
  page.setDefaultTimeout(3500);
  const errors = [];
  const frames = [];
  page.on("pageerror", error => errors.push(error));
  await exercise(page, async label => {
    await page.waitForFunction(() => window.testApp);
    const state = await snapshot(page);
    assert.equal(errors.length, 0, errors[0]?.stack);
    assert.equal(state.error, undefined);
    const { rows, ...frame } = state;
    const digest = createHash("sha256").update(JSON.stringify(rows)).digest("hex");
    const sample = rows.filter((row, i) => i < 6 || i >= rows.length - 2 || row.active || row.edited || row.selected);
    frames.push({ label, pending: frame.pending, screen: frame.screen, scroll: frame.scroll, count: rows.length, digest, sample });
    return state;
  }, assert, { mutate });

  const file = process.env.CLOTS_RECORDING ?? join(folder, "recording.txt");
  const text = frames.map(frame => JSON.stringify(frame)).join("\n") + "\n";
  if (write) writeFileSync(file, text);
  else {
    const expected = readFileSync(file, "utf8").split("\n");
    const actual = text.split("\n");
    const first = [...Array(Math.max(expected.length, actual.length)).keys()].find(i => expected[i] !== actual[i]);
    if (mutate) {
      assert.equal(frames[first]?.label, "older assign succeeds after reorder", "wrong reply must break the intended frame");
      assert.match(actual[first], /wrong owner/);
      console.log(`Wrong reply detected at frame ${first + 1}: ${frames[first].label}`);
    } else if (first !== undefined) {
      throw Error(`Recording differs at frame ${first + 1} (${frames[first]?.label ?? "missing"})\nexpected: ${expected[first]}\nactual:   ${actual[first]}`);
    }
  }
  if (!mutate) console.log(`${write ? "Recorded" : "Matched"} ${frames.length} Chromium frames`);
} finally {
  await browser.close();
  server?.close();
}

function snapshot(page) {
  return page.evaluate(async () => {
    for (let i = 0; i < 2; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      testApp.flush();
    }
    const ids = window.rowIdentities ??= { map: new WeakMap(), next: 1 };
    const rowSelector = "[data-issue], [data-row-id]";
    const normalize = text => text?.replace(/\s+/gu, " ").trim() ?? "";
    const describe = node => {
      const field = node.matches("input, textarea");
      return {
        text: field ? node.value : normalize(node.textContent),
        ...(field && { label: normalize(node.labels?.[0]?.textContent) }),
        ...(node.disabled && { disabled: true }),
        ...(node === document.activeElement && {
          focus: true,
          ...(field && { selection: [node.selectionStart, node.selectionEnd] }),
        }),
      };
    };
    const rows = Array.from(document.querySelectorAll(rowSelector), node => {
      if (!ids.map.has(node)) ids.map.set(node, ids.next++);
      return {
        id: node.dataset.issue ?? node.dataset.rowId,
        node: ids.map.get(node),
        class: node.className,
        ...(node.querySelector('[aria-pressed="true"]') && { selected: true }),
        ...(node.contains(document.activeElement) && { active: true }),
        controls: Array.from(node.querySelectorAll("button, input, textarea"), describe),
      };
    });
    const screen = Array.from(document.querySelectorAll("#app button, #app input, #app b, #app p"), node => node)
      .filter(node => !node.closest(rowSelector)).map(describe);
    const feed = document.querySelector("[data-scroll]");
    const scroll = feed ? {
      overflow: feed.scrollHeight > feed.clientHeight,
      position: !feed.scrollTop ? "top" : feed.scrollTop + feed.clientHeight >= feed.scrollHeight - 1 ? "bottom" : "middle",
    } : null;
    return { pending: testApp.host.pending(), error: testApp.error(), screen, scroll, rows };
  });
}
