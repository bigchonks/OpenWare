import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { expectPhoneParts, type PhonePart, phonePartProblems } from "./phones.ts";

const EVERY: PhonePart[] = ["menus", "toolbar", "panel", "several"];
const READY = `export const Frame = () => <main>
	<header class="toolbar">
		<button class="menu-bar__open quiet" popovertarget="menus">Menu</button>
		<nav id="menus" class="menu-bar" popover="auto" />
	</header>
	<aside classList={{ "side-panel": true, "side-panel--closable": true }} />
	<button class={\`quiet \${"touch-only"}\`}>Select Several</button>
	<i style={{ "touch-action": "none" }} onPointerMove={drag} />
</main>;`;

let tool = "";
const write = (text: string) => writeFileSync(join(tool, "src/frame.tsx"), text);

beforeEach(() => {
	tool = mkdtempSync(join(tmpdir(), "openware-phones-"));
	mkdirSync(join(tool, "src"));
	write(READY);
});
afterEach(() => rmSync(tool, { recursive: true }));

test("a tool made of the phone parts has no problems", () => {
	expect(phonePartProblems(tool, EVERY)).toEqual([]);
	expectPhoneParts(tool, EVERY);
});

test("each part a tool lacks is a problem, and only the parts asked for count", () => {
	write("export const Frame = () => <main class='frame' />;");
	expect(phonePartProblems(tool, EVERY)).toHaveLength(EVERY.length);
	expect(phonePartProblems(tool, [])).toEqual([]);
	expect(() => expectPhoneParts(tool, ["toolbar"])).toThrow("not made for a phone yet");
});

test("the Menu button has to open the menu bar", () => {
	write(READY.replace('popovertarget="menus"', 'popovertarget="others"'));
	expect(phonePartProblems(tool, EVERY).join()).toContain("popovertarget");
});

test("a drag follows a finger and does not scroll", () => {
	write(READY.replace("touch-action", "cursor"));
	expect(phonePartProblems(tool, EVERY).join()).toContain("touch-action: none");
	write(READY.replace("onPointerMove", "onMouseMove"));
	writeFileSync(join(tool, "src/drag.ts"), 'window.addEventListener("mousemove", drag);');
	expect(phonePartProblems(tool, EVERY)).toEqual([
		"src/drag.ts follows mousemove; a finger only sends pointermove.",
		"src/frame.tsx follows mousemove; a finger only sends pointermove.",
	]);
});
