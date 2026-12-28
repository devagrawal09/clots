export async function exercise(page, record, assert) {
  const row = id => page.locator(`[data-row-id="${id}"]`);
  const input = id => page.getByRole("textbox", { name: `Draft for ${id}`, exact: true });
  const button = (name, root = page) => root.getByRole("button", { name, exact: true });
  const click = async (label, name, root) => {
    await button(name, root).click();
    return record(label);
  };
  const scroll = async (y, change, rowId) => page.evaluate(([target, name, id]) => {
    const feed = document.querySelector('[data-scroll="rows"]');
    const before = feed.scrollHeight;
    if (name) {
      const controls = id === undefined ? ".controls" : `[data-row-id="${id}"]`;
      [...document.querySelectorAll(`${controls} button`)].find(n => n.textContent === name).click();
      testApp.flush();
    }
    feed.scrollTo(0, target);
    return { before, height: feed.scrollHeight, top: feed.scrollTop, max: feed.scrollHeight - feed.clientHeight };
  }, [y, change, rowId]);
  await page.goto("/?test");
  const seed = await record("initial 120");
  assert.equal(seed.rows.length, 120);
  assert((await row(0).boundingBox()).height > (await row(1).boundingBox()).height);
  assert.equal(await input(17).inputValue(), "Row 17");
  await input(17).fill("unfinished draft");
  await record("edit offscreen draft using native focus");
  await click("first local bump", "Bump: 0", row(17));
  const bumped = await click("second local bump", "Bump: 1", row(17));
  assert.equal(await input(17).inputValue(), "unfinished draft");
  assert.equal(await button("Bump: 2", row(17)).count(), 1);
  const original = bumped.rows.find(row => row.id === "17").node;

  const swapped = await click("swap rows 2 and 17", "Swap rows");
  assert.equal(swapped.rows[2].id, "17");
  assert.equal(swapped.rows[17].id, "2");
  assert.equal(swapped.rows[2].node, original);
  assert.equal(await input(17).inputValue(), "unfinished draft");
  assert.equal(await button("Bump: 2", row(17)).count(), 1);

  const bulk = await click("bulk edit all rows", "Bulk edit");
  assert.equal(bulk.rows[2].node, original);
  assert.equal(await input(17).inputValue(), "unfinished draft");
  assert.equal(await button("Bump: 2", row(17)).count(), 1);
  assert.equal(await input(18).inputValue(), "Edited 18");
  assert(bulk.rows.filter(r => r.id !== "17").every(r => r.controls[0].text === `Edited ${r.id}`));

  const one = await click("append one", "Append 1");
  assert.equal(one.rows.length, 121);
  assert.equal(await input(120).inputValue(), "Row 120");
  const grown = await scroll(1_000_000, "Append 1000");
  assert(grown.height > grown.before && grown.top === grown.max);
  const many = await record("append a thousand and scroll past the new end");
  assert.equal(many.rows.length, 1121);
  assert.equal(await input(1120).inputValue(), "Row 1120");
  assert.equal(await button("Bump: 0", row(1120)).count(), 1);

  await button("Remove", row(0)).focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await record("tab across row boundary");
  assert.equal(await input(1).evaluate(el => el === document.activeElement), true);

  await input(1120).focus();
  assert.equal((await record("focus reveals far row")).scroll.position, "bottom");
  await input(17).focus();
  await record("return to edited row");
  assert.equal(await input(17).inputValue(), "unfinished draft");
  await input(17).press("Home");
  await input(17).press("Shift+ArrowRight");
  const selected = () => input(17).evaluate(el => [el === document.activeElement, el.selectionStart, el.selectionEnd]);
  assert.deepEqual(await selected(), [true, 0, 1]);
  const beyond = await scroll(1_000_000);
  assert.equal(beyond.top, beyond.max);
  assert.deepEqual(await selected(), [true, 0, 1], "scrolling away doesn't blur or change the selection");
  await record("scroll past end with field still focused");
  assert.equal((await scroll(-100)).top, 0);
  assert.deepEqual(await selected(), [true, 0, 1]);
  await record("negative offset clamps to top with field still focused");

  const removed = await scroll(1_000_000, "Remove", 17);
  assert(removed.height < removed.before && removed.max > 0 && removed.top === removed.max);
  await record("remove edited row and scroll past the shorter end");
  assert.equal(await row(17).count(), 0);
  assert.equal(await input(18).inputValue(), "Edited 18");
  assert.equal(await button("Bump: 0", row(18)).count(), 1);
  const shrunk = await scroll(1_000_000, "Clear");
  assert(shrunk.height < shrunk.before && shrunk.top === 0 && shrunk.max === 0);
  assert.equal((await record("clear and scroll past the shortened end")).rows.length, 0);

  await click("one fitting row", "Append 1");
  const fitting = await scroll(1_000_000);
  assert.equal(fitting.max, 0);
  assert.equal(fitting.top, 0);
  await record("scroll on a fitting list stays at top");
  const detached = await page.evaluate(async () => {
    const feed = document.querySelector('[data-scroll="rows"]');
    feed.remove();
    await feed.scrollTo(0, 1_000_000);
    return { connected: feed.isConnected, top: feed.scrollTop };
  });
  assert.deepEqual(detached, { connected: false, top: 0 });
  assert.equal((await record("scroll on a detached element does nothing")).scroll, null);
}
