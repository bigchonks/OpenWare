import type { Frame, Page } from "@playwright/test";

// What a tool has to be on a phone (docs/styling.md#phones), measured in its own page. The interface
// check fails on these, and a miner's look at its work lists them.

export interface Named {
	role: string;
	name: string;
}

/** On its side, the size of the phone that the upright one is. */
export const ON_ITS_SIDE = { width: 844, height: 340 };

/** The work's share of the height: half, with room for a thin bar that belongs to it. */
const SHARE = 0.45;
const NAMED = 6;

/** The controls in `part` that a finger cannot reach or hit, in words. Runs in the tool's page. */
function unreachable(part: Element | null): string[] {
	const controls = `button, input, select, textarea, a[href], [role="button"], [role="combobox"],
		[role="slider"], [role="spinbutton"], [role="tab"], [role="checkbox"], [role^="menuitem"]`;
	const nameOf = (control: Element) =>
		(control.getAttribute("aria-label") ?? control.textContent ?? "").trim().slice(0, 40) ||
		control.tagName.toLowerCase();
	const swiped = (control: Element) => {
		for (let at = control.parentElement; at !== null; at = at.parentElement) {
			const { overflowX } = getComputedStyle(at);
			if (/auto|scroll/.test(overflowX) && at.scrollWidth > at.clientWidth) return true;
		}
		return false;
	};
	const found = [...(part ?? document).querySelectorAll(controls)]
		.filter((control) => control.checkVisibility({ visibilityProperty: true }))
		.map((control) => ({ control, box: control.getBoundingClientRect() }))
		// What only a screen reader meets is a pixel wide.
		.filter(({ box }) => box.width > 1 && box.height > 1);
	const listed = (what: string, some: typeof found) =>
		some.length === 0 ? [] : [`${what}: ${some.map(({ control }) => nameOf(control)).join(", ")}`];
	const off = found.filter(
		({ control, box }) => (box.left < -1 || box.right > innerWidth + 1) && !swiped(control),
	);
	const small = found.filter(
		({ control, box }) => control.matches("button") && Math.min(box.width, box.height) < 24,
	);
	return [
		...listed("off the side of the screen", off.slice(0, 6)),
		...listed("too small for a finger, under 24 pixels", small.slice(0, 6)),
	];
}

/** What is wrong with the tool as it stands, at the size its page has now. */
export async function misfits(frame: Frame): Promise<string[]> {
	const wide = await frame.evaluate(() => document.documentElement.scrollWidth - innerWidth);
	const found = await frame.evaluate(unreachable, null);
	return wide > 1 ? [`the tool is ${wide} pixels wider than the screen`, ...found] : found;
}

/** What is wrong with an open dialog. */
export async function dialogMisfits(frame: Frame, name: string): Promise<string[]> {
	const dialog = frame.getByRole("dialog", { name, exact: true });
	const box = await dialog.evaluate((element) => {
		const { left, right } = element.getBoundingClientRect();
		return left < -1 || right > innerWidth + 1;
	});
	const found = await dialog.evaluate(unreachable);
	return box ? ["the dialog is wider than the screen", ...found] : found;
}

/** Whether the part that holds the work has its share of an upright phone, and if not, how much. */
export async function crowded(frame: Frame, workspace: Named): Promise<string[]> {
	const part = frame.getByRole(workspace.role as Parameters<Frame["getByRole"]>[0], {
		name: workspace.name,
		exact: true,
	});
	if ((await part.count()) === 0) return [];
	const share = await part.first().evaluate((element) => {
		const { top, bottom } = element.getBoundingClientRect();
		return Math.max(0, Math.min(bottom, innerHeight) - Math.max(top, 0)) / innerHeight;
	});
	if (share >= SHARE) return [];
	return [`${workspace.name} has ${Math.round(share * 100)}% of the height, and needs half`];
}

/** Everything `misfits` and `crowded` find, with the phone upright and on its side. */
export async function phoneProblems(
	page: Page,
	frame: Frame,
	workspace: Named | null,
): Promise<string[]> {
	const upright = page.viewportSize();
	const found = [
		...(await misfits(frame)),
		...(workspace === null ? [] : await crowded(frame, workspace)),
	];
	await page.setViewportSize(ON_ITS_SIDE);
	const aside = await misfits(frame);
	if (upright !== null) await page.setViewportSize(upright);
	return [...found, ...aside.map((problem) => `held on its side, ${problem}`)].slice(0, 2 * NAMED);
}
