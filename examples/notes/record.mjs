import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { serveNotes } from "./web.mjs";

const here = import.meta.dirname;
const scenario = JSON.parse(readFileSync(join(here, "scenario.json"), "utf8"));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
let server;
try {
  server = await serveNotes();
  const page = await browser.newPage({ viewport: { width: 900, height: 600 }, colorScheme: "light" });
  const errors = [];
  page.on("pageerror", error => errors.push(error));
  await page.goto(`${server.url}/?test`);
  await page.waitForFunction(() => window.notesTest);
  const locate = name => name === "Save"
    ? page.getByRole("button", { name, exact: true })
    : page.getByRole("textbox", { name, exact: true });
  const row = id => page.locator(`[data-note="${id}"]`);
  const actionTimeout = { timeout: 2500 };
  const steps = {
    mount: () => {},
    reply: (number, ok) => page.evaluate(([number, ok]) => notesTest.host.reply(number, ok), [number, ok]),
    click: name => page.getByRole("button", { name, exact: true }).click(actionTimeout),
    field: (name, value) => locate(name).fill(value, actionTimeout),
    press: (name, key) => locate(name).press(key, actionTimeout),
    note: id => row(id).getByRole("button").click(actionTimeout),
    pin: id => row(id).getByRole("checkbox").click(actionTimeout),
    folder: id => page.locator(`[data-folder="${id}"]`).click(actionTimeout),
  };
  const frames = [];
  let frame;
  for (const [i, step] of scenario.entries()) {
    try {
      await steps[step[0]](...step.slice(1));
      frame = await snapshot(page);
      assert.equal(errors.length, 0, errors[0]?.stack);
      assert.equal(frame.error, undefined);
      frames.push(`${String(i + 1).padStart(2, "0")} ${JSON.stringify(step)}\npending ${JSON.stringify(frame.pending)}\n${frame.tree}`);
    } catch (error) {
      throw Error(`Step ${i + 1} ${JSON.stringify(step)}\n${frame?.tree ?? ""}`, { cause: error });
    }
  }

  // These also catch a replay that could still finish after silently losing an edit.
  assert.match(frames[0], /Loading notes…/);
  assert.match(frames[1], /Could not load notes/);
  assert.match(frames[3], /data-folder=1 node=\d+ selected=true/);
  assert.match(frames[3], /data-folder=2 node=\d+ selected=false/);
  assert.match(frames[4], /data-note=11 node=\d+ selected=true/);
  assert.match(frames[7], /"Saving"/);
  assert.match(frames[12], /\[3,"save",11.*\[4,"save",21/);
  assert.match(frames[13], /pending \[\[3,"save",11/);
  assert.match(frames[16], /Could not save\. Your draft is still here\./);
  assert.match(frames[16], /value="Notebook and charger\.\\nAdd a raincoat and boots\."/);
  assert.match(frames[18], /"Saved"/);
  assert.match(frames[23], /No matching notes/);
  assert.match(frames[36], /This folder is empty/);
  assert.doesNotMatch(frames[32], /data-note=11/);
  assert.deepEqual(frame.pending, []);
  assertRowIdentity(frames);
  writeFileSync(process.env.NOTES_RECORDING ?? join(here, "recording.txt"), frames.join("\n\n") + "\n");

  if (process.env.NOTES_SCREENSHOTS) {
    const out = process.env.NOTES_SCREENSHOTS;
    mkdirSync(out, { recursive: true });
    for (const colorScheme of ["light", "dark"]) {
      for (const [width, height] of [[900, 600], [600, 400]]) {
        await page.emulateMedia({ colorScheme });
        await page.setViewportSize({ width, height });
        await page.goto(server.url);
        await page.getByText("Weekend plans", { exact: true }).click(actionTimeout);
        await page.getByLabel("Body", { exact: true }).focus();
        await page.mouse.move(0, 0);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), height);
        await page.screenshot({ path: join(out, `${colorScheme}-${width}x${height}.png`) });
      }
    }
  }
  console.log(`Recorded ${frames.length} Solid DOM frames`);
} finally {
  await browser.close();
  server?.close();
}

function assertRowIdentity(frames) {
  const identity = (frame, id) => frames[frame - 1].match(new RegExp(`data-note=${id} node=(\\d+)`))?.[1];
  assert.ok(identity(19, 13));
  assert.equal(identity(19, 13), identity(20, 13), "pinning moves the existing row");
  assert.equal(identity(20, 13), identity(22, 13), "unpinning moves the existing row back");
  assert.equal(identity(22, 11), identity(23, 11), "surviving a filter preserves the same row");
  assert.equal(identity(24, 11), undefined);
  assert.ok(identity(25, 11));
  assert.notEqual(identity(25, 11), identity(23, 11), "a filtered-out row is mounted anew");
}

async function snapshot(page) {
  return page.evaluate(async () => {
    // Let promise reactions and Solid finish without waiting for pending host
    // requests; those can only settle in an explicit scenario step.
    await new Promise(resolve => requestAnimationFrame(resolve));
    notesTest.flush();
    await new Promise(resolve => requestAnimationFrame(resolve));
    notesTest.flush();
    const identities = window.rowIdentities ??= { nodes: new WeakMap(), next: 1 };
    const lines = [];
    const json = JSON.stringify;
    function visit(node, depth) {
      const indent = "  ".repeat(depth);
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.nodeValue.replace(/\s+/gu, " ").trim();
        if (text) lines.push(`${indent}text ${json(text)}`);
        return;
      }
      if (!(node instanceof HTMLElement) || getComputedStyle(node).display === "none" ||
          getComputedStyle(node).visibility === "hidden") return;
      const fields = [node.localName];
      for (const attr of ["type", "role", "id", "for", "aria-label", "placeholder"]) {
        if (node.hasAttribute(attr)) fields.push(`${attr}=${json(node.getAttribute(attr))}`);
      }
      for (const attr of ["data-folder", "data-note"]) {
        if (!node.hasAttribute(attr)) continue;
        if (!identities.nodes.has(node)) identities.nodes.set(node, identities.next++);
        fields.push(`${attr}=${node.getAttribute(attr)}`, `node=${identities.nodes.get(node)}`);
      }
      const selected = node.getAttribute("aria-pressed") ?? (node.hasAttribute("data-note")
        ? node.querySelector(".note-link").getAttribute("aria-pressed") : null);
      if (selected !== null) fields.push(`selected=${selected}`);
      if (node instanceof HTMLInputElement && node.type === "checkbox") fields.push(`checked=${node.checked}`);
      else if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) fields.push(`value=${json(node.value)}`);
      if ("disabled" in node) fields.push(`disabled=${node.disabled}`);
      if (node === document.activeElement) fields.push("focus");
      lines.push(indent + fields.join(" "));
      for (const child of node.childNodes) visit(child, depth + 1);
    }
    visit(document.querySelector("main"), 0);
    return { tree: lines.join("\n"), pending: notesTest.host.pending(), error: notesTest.error() };
  });
}
