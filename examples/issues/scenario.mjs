export async function exercise(page, record, assert, { mutate }) {
  const rows = page.locator("[data-issue]");
  const row = id => page.locator(`[data-issue="${id}"]`);
  const button = (name, root = page) => root.getByRole("button", { name, exact: true });
  const search = page.getByRole("textbox", { name: "Search titles", exact: true });
  const status = () => page.locator(".notice").innerText();
  const owner = id => row(id).locator(".owner").innerText();
  const reply = (id, ok = true, wrong = false) =>
    page.evaluate(args => testApp.host.reply(...args), [id, ok, wrong]);
  const press = async (label, name, id) => {
    await button(name, id === undefined ? page : row(id)).click();
    return record(label);
  };

  await page.goto("/?test");
  assert.deepEqual((await record("loading")).pending, [[1, "load"]]);
  await reply(1, false);
  await record("load failed");
  assert.equal(await page.getByRole("alert").innerText(), "Could not load issues");
  assert.deepEqual((await press("retry load", "Retry")).pending, [[2, "load"]]);
  await reply(2);
  const seed = await record("loaded 120 issues");
  assert.equal(seed.rows.length, 120);
  assert.equal(await page.locator(".controls b").innerText(), "60 open");
  assert.equal(seed.scroll.overflow, true);
  assert((await row(3).boundingBox()).height > (await row(1).boundingBox()).height, "the long title wraps");

  const feed = page.locator('[data-scroll="issues"]');
  await feed.hover();
  await page.mouse.wheel(0, 600);
  await page.waitForFunction(() => document.querySelector('[data-scroll="issues"]').scrollTop > 0);
  assert.equal((await record("wheel scrolls feed")).scroll.position, "middle");
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  await search.pressSequentially("task");
  assert.equal((await record("search resets scroll")).scroll.position, "top");
  await search.fill("");
  await record("restore unfiltered view");

  await feed.hover();
  await page.mouse.wheel(0, 600);
  await page.waitForFunction(() => document.querySelector('[data-scroll="issues"]').scrollTop > 0);
  assert.equal((await press("filter resets scroll", "Filter: all")).scroll.position, "top");
  await press("return to all issues", "Filter: open");

  await page.locator("label[for=issue-search]").click();
  assert.equal(await search.evaluate(el => el === document.activeElement), true);
  await record("label focuses search");
  await search.press("Tab");
  assert.equal(await button("issue 1").evaluate(el => el === document.activeElement), true);
  await record("tab to title");
  await page.keyboard.press("Shift+Tab");
  assert.equal(await search.evaluate(el => el === document.activeElement), true);
  await record("shift-tab back to search");
  await button("issue 1").press("Enter");
  assert.equal((await record("enter selects title")).rows[0].selected, true);
  await press("owner selects row", "alex", 2);
  assert.equal(await row(2).locator(".owner").getAttribute("aria-pressed"), "true");
  await press("dark content palette", "Dark theme");
  assert.equal(await page.locator("main.dark").count(), 1);
  await press("light content palette", "Light theme");

  const onlyOpen = await press("open filter", "Filter: all");
  assert.equal(onlyOpen.rows.length, 60);
  assert(onlyOpen.rows.every(row => row.controls[1].text === "nobody"));
  await press("all filter", "Filter: open");

  await press("first assign pending", "Take", 1);
  assert.equal(await owner(1), "me");
  const overlapping = await press("second assign pending", "Take", 3);
  assert.deepEqual(overlapping.pending, [[3, "assign", 1], [4, "assign", 3]]);
  assert.equal(await owner(3), "me");
  assert.equal(await page.locator(".controls b").innerText(), "58 open");
  await search.pressSequentially("task 12", { delay: 0 });
  const typed = await record("fast search during saves");
  assert.deepEqual(typed.rows.map(r => r.id), ["12", "120"]);
  assert.deepEqual(typed.pending, overlapping.pending);
  await search.fill("no such issue");
  assert.equal((await record("no search results")).rows.length, 0);
  assert.equal(await status(), "Nothing to triage");
  await search.fill("");
  await record("clear search during saves");

  const reordered = await press("move issue 3 above issue 1", "Move to top", 3);
  assert.deepEqual(reordered.rows.slice(0, 3).map(r => r.id), ["3", "1", "2"]);
  await press("delete pending issue 3", "Delete", 3);
  assert.equal(await row(3).count(), 0);
  const shifted = await press("move issue 7 into issue 1's old slot", "Move to top", 7);
  assert.deepEqual(shifted.rows.slice(0, 3).map(r => r.id), ["7", "1", "2"]);
  await reply(4);
  const newer = await record("newer reply for deleted row");
  assert.deepEqual(newer.pending, [[3, "assign", 1]]);
  assert.equal(await owner(2), "alex");
  await reply(3, true, mutate);
  const older = await record("older assign succeeds after reorder");
  assert.deepEqual(older.pending, []);
  if (!mutate) assert.equal(await owner(1), "sam");
  assert.equal(await owner(2), "alex");
  assert.equal(await owner(7), "nobody");
  assert.equal(await row(3).count(), 0);

  await press("assign before failure", "Take", 5);
  assert.equal(await owner(5), "me");
  await reply(5, false);
  await record("assign failed and guess reverted");
  assert.equal(await owner(5), "nobody");
  assert.equal(await status(), "Could not assign #5");
  await press("delete selected row", "Delete", 2);
  assert.equal(await rows.locator('[aria-pressed="true"]').count(), 0);
  await press("new issue pending", "New issue");
  await reply(6, false);
  assert.equal((await record("new failed")).rows.length, 118);
  assert.equal(await status(), "Could not create issue");
  await press("retry new issue", "New issue");
  await reply(7);
  const added = await record("new succeeded");
  assert.equal(added.rows.length, 119);
  assert.equal(added.rows.at(-1).id, "121");
  assert.equal(await status(), "");

  await page.goto("/?test&count=0");
  await record("empty host loading");
  await reply(1);
  assert.equal((await record("empty host loaded")).rows.length, 0);
  assert.equal(await status(), "Nothing to triage");
  assert.equal(await page.locator(".controls b").innerText(), "0 open");
}
