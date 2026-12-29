import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { expect, type Page, test } from "@playwright/test";
import { themeFor } from "../../packages/tool-sdk/src/theme.ts";
import { dialogMisfits, phoneProblems } from "../harness/phone-support.ts";

// What every tool gets on a phone from Openware stylesheet and the SDK (docs/styling.md#phones),
// on a page with each part a tool is made of.

const file = (path: string) =>
	readFileSync(new URL(`../../packages/tool-sdk/${path}`, import.meta.url), "utf8");
const TOKENS = Object.entries(themeFor("dark").tokens)
	.map(([name, value]) => `--openware-${name}: ${value}`)
	.join(";")
	.replaceAll('"', "'");

const FONT = ["Bold", "Italic", "Underline", "Strikethrough", "Subscript", "Superscript", "Clear"]
	.map(
		(name) => `<span class="icon-button">
			<button class="icon-button__control" aria-label="${name}">${name[0]}</button>
			<span role="tooltip" class="icon-button__tooltip">${name}</span></span>`,
	)
	.join("");

/** `.wide` stands for the rules of a tool that thinks of a wide window only. */
const TOOL = `<!doctype html><html lang="en" style="${TOKENS}"><head><meta name="viewport" content="width=device-width"><style>${file("styles/openware.css")}
	.wide { position: absolute; inset: 40px auto auto 600px; inline-size: 40rem; translate: 0 -90px; transform: scale(1.1); }
</style></head><body><main class="frame">
	<header class="toolbar">
		<button class="menu-bar__open quiet" popovertarget="menus">Menu</button>
		<nav id="menus" class="menu-bar" popover aria-label="Menu bar">
			<div class="menu"><button class="quiet" aria-haspopup="menu" data-opens="file">File</button>
				<div class="menu__list" role="menu" id="file" hidden>
					<button role="menuitem">New</button>
					<div class="menu"><button role="menuitem" aria-haspopup="menu" data-opens="export">Export</button>
						<div class="menu__list" role="menu" id="export" hidden><button role="menuitem">PDF</button></div>
					</div></div></div>
			${["Edit", "Insert", "Format", "Arrange", "Design", "Layout", "Review", "View", "Help"].map((name) => `<div class="menu"><button class="quiet" aria-haspopup="menu">${name}</button></div>`).join("")}
		</nav>
		<div class="toolbar__group" role="toolbar" aria-label="Font">${FONT}
			<div class="menu"><button aria-haspopup="menu" data-opens="colours">Colour</button>
				<div class="menu__list wide" role="menu" id="colours" hidden><button role="menuitem">Red</button>
					<div class="menu" data-hover="shades"><button role="menuitem" aria-haspopup="menu" data-opens="shades">Shades</button>
						<div class="menu__list" role="menu" id="shades" style="translate: 0 -90px" hidden><button role="menuitem">Light</button><button role="menuitem">Dark</button></div></div></div></div>
			<input aria-label="Size" value="12"><button class="touch-only">Select Several</button></div>
		<button class="primary toolbar__end">Save</button>
	</header>
	<section class="workspace" aria-label="Document"><p>Text</p><button data-dialog="options">Options</button>
		<button data-dialog="find">Find</button></section>
	<aside class="side-panel side-panel--closable" aria-label="Styles" hidden style="display:none">Styles</aside>
	<dialog class="wide" id="options" aria-label="Options"><p style="block-size: 3000px">Long</p><button>OK</button></dialog>
	<dialog class="wide" id="find" aria-label="Find"><p style="block-size: 3000px">Long</p></dialog>
</main></body></html>`;

/** The tool's own part: its menus open and close, its dialogs open, and it has a right-click menu. */
function runTool(): void {
	const ran: string[] = [];
	Object.assign(window, { ran });
	document.addEventListener("click", ({ target }) => {
		if (!(target instanceof HTMLElement)) return;
		const { opens, dialog } = target.dataset;
		if (opens !== undefined) document.getElementById(opens)?.toggleAttribute("hidden");
		else if (target.matches("[role=menuitem]")) ran.push(target.textContent ?? "");
		const found = document.getElementById(dialog ?? "") as HTMLDialogElement | null;
		if (dialog === "options") found?.showModal();
		if (dialog === "find") found?.show();
	});
	// Desktop tools open a submenu for a mouse that rests on its item, and close it as it leaves.
	for (const item of document.querySelectorAll<HTMLElement>("[data-hover]")) {
		const list = document.getElementById(item.dataset.hover ?? "");
		for (const kind of ["pointer", "mouse"]) {
			item.addEventListener(`${kind}enter`, () => list?.removeAttribute("hidden"));
			item.addEventListener(`${kind}leave`, () => list?.setAttribute("hidden", ""));
		}
	}
	document.querySelector(".workspace")?.addEventListener("contextmenu", (event) => {
		event.preventDefault();
		ran.push("right-click");
	});
}

async function openTool(page: Page): Promise<void> {
	await page.setContent(TOOL);
	const touch = stripTypeScriptTypes(file("src/touch.ts"));
	await page.addScriptTag({ type: "module", content: `${touch}\nfollowTouch(document);` });
	await page.evaluate(runTool);
}

const ran = (page: Page) => page.evaluate(() => (window as unknown as { ran: string[] }).ran);
const box = async (page: Page, selector: string) => {
	const found = await page.locator(selector).boundingBox();
	if (found === null) throw new Error(`${selector} is not shown`);
	return found;
};

const PHONES = { upright: { width: 360, height: 740 }, "on its side": { width: 740, height: 360 } };

for (const [held, viewport] of Object.entries(PHONES)) {
	test.describe(`a phone ${held}`, () => {
		test.use({ viewport, hasTouch: true });
		test.beforeEach(({ page }) => openTool(page));

		test("the toolbar is one row between Menu and the main action", async ({ page }) => {
			const row = await box(page, ".toolbar");
			expect(row.height).toBeLessThan(70);
			expect(await box(page, "[aria-label=Bold]")).toMatchObject({ width: 44, height: 44 });
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
			await page.getByRole("button", { name: "Clear" }).scrollIntoViewIfNeeded();
			await expect(page.getByRole("button", { name: "Select Several" })).toBeVisible();
			for (const name of ["Menu", "Save"]) {
				const button = page.getByRole("button", { name, exact: true });
				await expect(button).toBeInViewport({ ratio: 1 });
				await button.click({ trial: true });
			}
		});

		test("Menu opens every menu, and closes once an item ran", async ({ page }) => {
			const file = page.getByRole("button", { name: "File" });
			await expect(file).toBeHidden();
			const menu = page.getByRole("button", { name: "Menu", exact: true });
			await menu.tap();
			const { height } = await box(page, ".toolbar");
			const below = { x: 0, y: height, width: viewport.width, height: viewport.height - height };
			expect(await box(page, ".menu-bar")).toEqual(below);
			await menu.tap();
			await expect(file, "Menu closes it again").toBeHidden();
			await menu.tap();
			await file.tap();
			await page.getByRole("menuitem", { name: "Export" }).tap();
			await expect(file, "opening a submenu runs nothing").toBeVisible();
			await page.getByRole("menuitem", { name: "PDF" }).tap();
			await expect(file).toBeHidden();
			expect(await ran(page)).toEqual(["PDF"]);
		});

		test("a toolbar's menu and a dialog are sheets, wherever the tool puts them", async ({
			page,
		}) => {
			await page.getByRole("button", { name: "Colour" }).tap();
			const menu = await box(page, "#colours");
			expect([menu.x, menu.width]).toEqual([0, viewport.width]);
			expect(menu.y + menu.height).toBeCloseTo(viewport.height, 0);
			await page.getByRole("menuitem", { name: "Red" }).tap();
			await page.evaluate(() => document.getElementById("colours")?.toggleAttribute("hidden"));

			await page.getByRole("button", { name: "Find" }).tap();
			const find = await box(page, "#find");
			expect([find.x, find.width]).toEqual([0, viewport.width]);
			expect(find.height).toBeLessThanOrEqual(viewport.height / 2);
			await page.evaluate(() => (document.getElementById("find") as HTMLDialogElement).close());

			await page.getByRole("button", { name: "Options" }).tap();
			expect(await box(page, "#options")).toEqual({ x: 0, y: 0, ...viewport });
			await page.getByRole("button", { name: "OK" }).tap();
		});

		test("a finger opens a submenu by its tap, not by hovering first", async ({ page }) => {
			await page.getByRole("button", { name: "Colour" }).tap();
			await page.getByRole("menuitem", { name: "Shades" }).tap();
			const [item, list] = [await box(page, "[data-opens=shades]"), await box(page, "#shades")];
			expect(list.y, "the submenu is under its item").toBeCloseTo(item.y + item.height, 0);
			await page.getByRole("menuitem", { name: "Dark" }).tap();
			expect(await ran(page)).toEqual(["Dark"]);
			await page.getByRole("menuitem", { name: "Shades" }).tap();
			await expect(page.getByRole("menuitem", { name: "Dark" })).toBeHidden();
			await page.getByRole("menuitem", { name: "Red" }).hover();
			await page.getByRole("menuitem", { name: "Shades" }).hover();
			await expect(
				page.getByRole("menuitem", { name: "Dark" }),
				"a mouse still hovers",
			).toBeVisible();
		});

		test("a panel that closes covers the tool", async ({ page }) => {
			await page.evaluate(() => document.querySelector("aside")?.removeAttribute("style"));
			expect(await box(page, "aside")).toEqual({ x: 0, y: 0, ...viewport });
		});
	});
}

test.describe("a finger", () => {
	test.use({ viewport: PHONES.upright, hasTouch: true });
	test.beforeEach(({ page }) => openTool(page));

	/** Puts a finger on the document for a while, and slips it aside first when `slip` says so. */
	const hold = (page: Page, ms: number, slip = 0) =>
		page.evaluate(
			async ([wait, aside]) => {
				const target = document.querySelector(".workspace p") as HTMLElement;
				const send = (type: string, x: number) =>
					target.dispatchEvent(
						new PointerEvent(type, {
							bubbles: true,
							isPrimary: true,
							pointerType: "touch",
							clientX: x,
							clientY: 90,
						}),
					);
				send("pointerdown", 40);
				if (aside > 0) send("pointermove", 40 + aside);
				await new Promise((done) => setTimeout(done, wait));
				send("pointerup", 40 + aside);
			},
			[ms, slip] as const,
		);

	test("a long press opens the right-click menu, and a tap or a swipe does not", async ({
		page,
	}) => {
		await hold(page, 100);
		await hold(page, 900, 30);
		expect(await ran(page)).toEqual([]);
		await hold(page, 900);
		expect(await ran(page)).toEqual(["right-click"]);
	});
});

test.describe("the winner check's measurements", () => {
	test.use({ viewport: PHONES.upright, hasTouch: true });
	test.beforeEach(({ page }) => openTool(page));

	const DOCUMENT = { role: "region", name: "Document" };
	const problems = (page: Page) => phoneProblems(page, page.mainFrame(), DOCUMENT);

	test("find nothing wrong with a tool made of Openware's parts", async ({ page }) => {
		expect(await problems(page)).toEqual([]);
		expect(page.viewportSize(), "upright again").toEqual(PHONES.upright);
		await page.getByRole("button", { name: "Options" }).tap();
		expect(await dialogMisfits(page.mainFrame(), "Options")).toEqual([]);
	});

	test("name what is out of reach, too small or in the way of the work", async ({ page }) => {
		await page.evaluate(() => {
			const add = (html: string) =>
				document.querySelector("main")?.insertAdjacentHTML("beforebegin", html);
			add(
				`<div style="overflow: hidden"><button style="margin-inline-start: 340px">Lost</button></div>`,
			);
			add(`<button aria-label="Tiny" style="min-block-size: 0; block-size: 12px"></button>`);
			add(`<div style="block-size: 400px"></div>`);
		});
		expect(await problems(page)).toEqual([
			"off the side of the screen: Lost",
			"too small for a finger, under 24 pixels: Tiny",
			expect.stringMatching(/^Document has \d+% of the height, and needs half$/),
			"held on its side, too small for a finger, under 24 pixels: Tiny",
		]);
		await page.getByRole("button", { name: "Options" }).tap();
		await page.evaluate(() => {
			const button = document.querySelector("#options button") as HTMLElement;
			button.style.marginInlineStart = "400px";
			(document.getElementById("options") as HTMLElement).style.setProperty(
				"overflow",
				"hidden",
				"important",
			);
		});
		expect(await dialogMisfits(page.mainFrame(), "Options")).toEqual([
			"off the side of the screen: OK",
		]);
	});
});

test.describe("a wide window", () => {
	test.use({ viewport: { width: 1280, height: 800 } });

	test("shows the menus in a row and no Menu button", async ({ page }) => {
		await openTool(page);
		for (const name of ["Menu", "Select Several"]) {
			await expect(page.getByRole("button", { name, exact: true })).toBeHidden();
		}
		for (const name of ["File", "Help"]) {
			await expect(page.getByRole("button", { name })).toBeInViewport();
		}
		expect((await box(page, ".menu-bar")).height).toBeLessThan(40);
		await page.getByRole("button", { name: "File" }).click();
		const file = await box(page, "#file");
		expect(file.width).toBeLessThan(400);
	});
});
