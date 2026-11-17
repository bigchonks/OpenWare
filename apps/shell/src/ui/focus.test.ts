import { afterEach, describe, expect, it } from "vitest";
import { focusAfterRemoval, focusAfterReplacement } from "./focus.ts";

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/** A list with one Remove button per name, as it stands after a row has been removed. */
function list(...names: string[]): void {
	const rows = names.map((name) => `<li><button class="remove">${name}</button></li>`).join("");
	document.body.innerHTML = `<h2 id="heading">Rows</h2><button id="add">Add</button><ul>${rows}</ul>`;
}

describe("focus after a row is removed", () => {
	afterEach(() => document.body.replaceChildren());

	it("goes to the control of the row that took the removed row's place", async () => {
		list("a", "c");
		focusAfterRemoval(".remove", 1, "#add");
		await nextFrame();
		expect(document.activeElement?.textContent).toBe("c");
	});

	it("goes to the row before when the last row was removed", async () => {
		list("a", "b");
		focusAfterRemoval(".remove", 2, "#add");
		await nextFrame();
		expect(document.activeElement?.textContent).toBe("b");
	});

	it("goes to the fallback control when no row is left, and leaves its tab stop alone", async () => {
		list();
		focusAfterRemoval(".remove", 0, "#add");
		await nextFrame();
		expect(document.activeElement?.id).toBe("add");
		expect(document.activeElement?.hasAttribute("tabindex")).toBe(false);
	});

	it("makes a heading focusable from script when that is the fallback", async () => {
		list();
		focusAfterRemoval(".remove", 0, "#heading");
		await nextFrame();
		expect(document.activeElement?.id).toBe("heading");
		expect(document.activeElement?.getAttribute("tabindex")).toBe("-1");
	});
});

describe("focus after content replaces the focused control", () => {
	afterEach(() => document.body.replaceChildren());

	/** Puts `html` in the main region and returns the element marked as the replaced control's place. */
	function page(html: string): Element | null {
		document.body.innerHTML = `<main id="content">${html}</main>`;
		return document.querySelector("[data-place]");
	}
	const SECTION = `<section aria-labelledby="heading"><h2 id="heading">Passkeys</h2><div data-place></div></section>`;

	it("goes to the heading of the section around it", async () => {
		focusAfterReplacement(page(SECTION));
		await nextFrame();
		expect(document.activeElement?.id).toBe("heading");
		expect(document.activeElement?.getAttribute("tabindex")).toBe("-1");
	});

	it("goes to the tab panel rather than to the tab that names it", async () => {
		const place = page(
			`<button id="tab">Cloud</button><div role="tabpanel" id="panel" aria-labelledby="tab" tabindex="-1"><section aria-labelledby="heading"><h2 id="heading">Files</h2></section><div data-place></div></div>`,
		);
		focusAfterReplacement(place);
		await nextFrame();
		expect(document.activeElement?.id).toBe("panel");
	});

	it("goes to the page content when no section holds it, or its section has left the page", async () => {
		focusAfterReplacement(page("<div data-place></div>"));
		await nextFrame();
		expect(document.activeElement?.id).toBe("content");

		const place = page(SECTION);
		document.getElementById("content")?.replaceChildren();
		document.getElementById("content")?.blur();
		focusAfterReplacement(place);
		await nextFrame();
		expect(document.activeElement?.id).toBe("content");
	});

	it("leaves focus where the user has put it meanwhile", async () => {
		const place = page(`${SECTION}<button id="other">Other</button>`);
		document.getElementById("other")?.focus();
		focusAfterReplacement(place);
		await nextFrame();
		expect(document.activeElement?.id).toBe("other");
	});
});
