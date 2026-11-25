import type { Atspi, Box, NodeRef, State } from "./atspi.ts";
import { input, type Modifier, type MouseButton } from "./input.ts";

/** The roles a spec's controls use. */
export type Role =
	| "region" | "button" | "link" | "checkbox" | "radio" | "textbox" | "spinbutton" | "slider"
	| "combobox" | "list" | "listitem" | "listbox" | "option" | "menu" | "menuitem" | "menuitemcheckbox"
	| "menuitemradio" | "toolbar" | "tablist" | "tab" | "tabpanel" | "group" | "status" | "alert" | "dialog"
	| "application" | "filechooser" | "cell"; // biome-ignore format: one list

/** The AT-SPI role names that each spec role reaches the accessibility bus as, through AccessKit or GTK. */
export const ATSPI_ROLES: Record<Role, string[]> = {
	region: ["landmark", "section"],
	button: ["push button", "toggle button", "button"],
	link: ["link"],
	checkbox: ["check box"],
	radio: ["radio button"],
	textbox: ["entry", "text", "password text"],
	spinbutton: ["spin button"],
	slider: ["slider"],
	combobox: ["combo box"],
	list: ["list"],
	listitem: ["list item"],
	listbox: ["list box"],
	option: ["list item"],
	menu: ["menu"],
	// The spec lists every item of a menu as a menuitem; one that switches something or is one of a
	// set of choices is drawn as a check or radio item, and is still found as the menu's item.
	menuitem: ["menu item", "check menu item", "radio menu item"],
	menuitemcheckbox: ["check menu item"],
	menuitemradio: ["radio menu item"],
	toolbar: ["tool bar"],
	tablist: ["page tab list"],
	tab: ["page tab"],
	tabpanel: ["scroll pane", "panel"],
	group: ["panel", "grouping"],
	status: ["status bar"],
	alert: ["notification", "alert"],
	dialog: ["dialog", "file chooser", "alert"],
	application: ["application"],
	// The system's file dialogs and the cells of their file lists, which no spec control names.
	filechooser: ["file chooser"],
	cell: ["table cell"],
};

export interface Query {
	/** One role, or several of which any matches, such as a menu item of any kind. */
	role?: Role | Role[];
	name?: string | RegExp;
	/** Matches the whole name, case and all; otherwise a case-insensitive part of it. Default true. */
	exact?: boolean;
}

const DEFAULT_WAIT_MS = 10_000;
const WAIT = { timeout: DEFAULT_WAIT_MS, interval: 100 };

/** Sets how long locators wait for an object by default; with no argument, back to 10 seconds. */
export function setWaitTimeout(ms = DEFAULT_WAIT_MS): void {
	WAIT.timeout = ms;
}
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Finds accessible objects in a native app the way Playwright's locators find elements. */
export class NativeLocator {
	private readonly atspi: Atspi;
	private readonly scopes: () => Promise<NodeRef[]>;
	private readonly query: Query;
	private readonly index: number | undefined;

	constructor(atspi: Atspi, scopes: () => Promise<NodeRef[]>, query: Query = {}, index?: number) {
		this.atspi = atspi;
		this.scopes = scopes;
		this.query = query;
		this.index = index;
	}

	getByRole(role: Role | Role[], options: Omit<Query, "role"> = {}): NativeLocator {
		return new NativeLocator(this.atspi, () => this.all(), { role, exact: true, ...options });
	}

	nth(index: number): NativeLocator {
		return new NativeLocator(this.atspi, this.scopes, this.query, index);
	}

	first(): NativeLocator {
		return this.nth(0);
	}

	last(): NativeLocator {
		return this.nth(-1);
	}

	private async matches(ref: NodeRef): Promise<boolean> {
		const { role, name, exact = true } = this.query;
		if (role !== undefined) {
			const actual = await this.atspi.role(ref);
			const roles = Array.isArray(role) ? role : [role];
			if (!roles.some((each) => ATSPI_ROLES[each].includes(actual))) return false;
		}
		if (name === undefined) return true;
		const actual = await this.atspi.name(ref);
		if (name instanceof RegExp) return name.test(actual);
		return exact ? actual === name : actual.toLowerCase().includes(name.toLowerCase());
	}

	/** Every match under the scopes, in tree order; with no query, the scopes themselves. */
	async all(): Promise<NodeRef[]> {
		const scopes = await this.scopes();
		if (this.query.role === undefined && this.query.name === undefined) return this.pick(scopes);
		const found: NodeRef[] = [];
		const visit = async (ref: NodeRef) => {
			for (const child of await this.atspi.children(ref).catch(() => [])) {
				if (await this.matches(child).catch(() => false)) found.push(child);
				await visit(child);
			}
		};
		for (const scope of scopes) await visit(scope);
		return this.pick(found);
	}

	private pick(found: NodeRef[]): NodeRef[] {
		if (this.index === undefined) return found;
		const one = found.at(this.index);
		return one === undefined ? [] : [one];
	}

	async count(): Promise<number> {
		return (await this.all()).length;
	}

	/** The names of every match, in tree order. A match that goes while its name is read is left out. */
	async names(): Promise<string[]> {
		const gone = Symbol("gone");
		const read = (ref: NodeRef) => this.atspi.name(ref).catch(() => gone);
		const names = await Promise.all((await this.all()).map(read));
		return names.filter((name) => name !== gone) as string[];
	}

	/** The one match, waiting for it; more than one is an error unless nth picked one. */
	async resolve(timeout = WAIT.timeout): Promise<NodeRef> {
		const deadline = Date.now() + timeout;
		for (;;) {
			const found = await this.all();
			if (found.length === 1) return found[0] as NodeRef;
			if (found.length > 1) throw this.ambiguous(found.length);
			if (Date.now() > deadline)
				throw new Error(`${this.describe()} was not found within ${timeout} ms`);
			await sleep(WAIT.interval);
		}
	}

	private ambiguous(count: number): Error {
		return new Error(`${this.describe()} matches ${count} objects; use nth()`);
	}

	describe(): string {
		const { role, name } = this.query;
		return `${role ?? "object"}${name === undefined ? "" : ` named ${String(name)}`}${this.index === undefined ? "" : ` [${this.index}]`}`;
	}

	async name(): Promise<string> {
		return this.atspi.name(await this.resolve());
	}

	async states(): Promise<Set<State>> {
		return this.atspi.states(await this.resolve());
	}

	async boundingBox(): Promise<Box> {
		return this.atspi.extents(await this.resolve());
	}

	/** The text an object shows: a text field's contents, or a status or readout's description. */
	async text(): Promise<string> {
		const ref = await this.resolve();
		if ((await this.atspi.interfaces(ref)).includes("org.a11y.atspi.Text")) {
			return this.atspi.text(ref);
		}
		return this.atspi.description(ref);
	}

	/** The current value of a slider, spin button or progress bar. */
	async value(): Promise<number> {
		return this.atspi.value(await this.resolve());
	}

	async isChecked(): Promise<boolean> {
		return (await this.states()).has("checked");
	}

	async isPressed(): Promise<boolean> {
		const states = await this.states();
		return states.has("pressed") || states.has("checked");
	}

	async isEnabled(): Promise<boolean> {
		const states = await this.states();
		return states.has("enabled") || states.has("sensitive");
	}

	/** Whether the one match is showing, without waiting for it: an object that is not there, or
	 * that goes while it is read, is not. More than one match is an error unless nth picked one. */
	async isVisible(): Promise<boolean> {
		const found = await this.all();
		if (found.length > 1) throw this.ambiguous(found.length);
		const [one] = found;
		if (one === undefined) return false;
		return this.atspi.states(one).then(
			(states) => states.has("showing"),
			() => false,
		);
	}

	async click(
		options: {
			button?: MouseButton;
			clickCount?: number;
			modifiers?: Modifier[];
			position?: { x: number; y: number };
		} = {},
	): Promise<void> {
		const box = await this.boundingBox();
		const point = options.position ?? { x: box.width / 2, y: box.height / 2 };
		await input.click({ x: box.x + point.x, y: box.y + point.y }, options);
	}

	async dblclick(options: { modifiers?: Modifier[] } = {}): Promise<void> {
		await this.click({ ...options, clickCount: 2 });
	}

	/** Gives the object the keyboard focus. */
	async focus(): Promise<void> {
		const ref = await this.resolve();
		const [grabbed] = await this.atspi.call(ref, "org.a11y.atspi.Component", "GrabFocus");
		if (grabbed !== true) await this.click();
	}

	async press(key: string): Promise<void> {
		await this.focus();
		await input.press(key);
	}

	/** Replaces the text of a text field or spin button as a person does: a click unless the
	 * keyboard focus is already in it, select all, typing, then `commit`, Enter by default. A
	 * second click would race with the selection and leave the old text in place. */
	async fill(value: string, commit = "Enter"): Promise<void> {
		if (!(await this.states()).has("focused")) await this.click();
		await input.press("ControlOrMeta+A");
		await input.type(value);
		if (commit !== "") await input.press(commit);
	}

	async setChecked(checked: boolean): Promise<void> {
		if ((await this.isChecked()) !== checked) await this.click();
	}

	/** Waits until the object is there or gone, or the one match is showing or not: for "visible"
	 * and "hidden" more than one match is an error unless nth picked one. */
	async waitFor(
		state: "attached" | "detached" | "visible" | "hidden" = "visible",
		timeout = WAIT.timeout,
	): Promise<void> {
		const deadline = Date.now() + timeout;
		for (;;) {
			const reached =
				state === "attached" || state === "detached"
					? (await this.count()) > 0 === (state === "attached")
					: (await this.isVisible()) === (state === "visible");
			if (reached) return;
			if (Date.now() > deadline)
				throw new Error(`${this.describe()} did not become ${state} within ${timeout} ms`);
			await sleep(WAIT.interval);
		}
	}
}
