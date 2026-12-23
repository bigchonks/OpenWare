/**
 * The controls of a native tool in a browser. The tool draws on a canvas, so the page keeps an
 * element for each control, with its role, name and place, for screen readers and tests. The
 * elements are clear and let the pointer through to the canvas, which draws and handles the rest.
 */

/** A control as packages/native-sdk/src/access.rs describes it. */
export interface Control {
	id: string;
	role: string;
	name?: string;
	/** Left, top, width and height in pixels of the canvas. */
	box?: [number, number, number, number];
	text?: string;
	value?: string;
	now?: number;
	least?: number;
	most?: number;
	checked?: boolean | "mixed";
	selected?: boolean;
	expanded?: boolean;
	disabled?: boolean;
	modal?: boolean;
	vertical?: boolean;
	children?: Control[];
}

export interface Shown {
	/** The id of the control with the keyboard focus. */
	focus: string;
	controls: Control[];
}

/** What a screen reader asks of a control. */
export type Act = (id: string, action: string, value?: string | number) => void;

const PRESSED = new Set(["button"]);
const CHECKED = new Set(["checkbox", "menuitemcheckbox", "menuitemradio", "radio", "switch"]);
const NUMBERS = new Set(["slider", "spinbutton", "progressbar"]);

/** The ARIA attributes of a control; undefined takes one away. */
function attributes(control: Control): Record<string, string | undefined> {
	const text = (value: string | number | boolean | undefined) =>
		value === undefined ? undefined : String(value);
	const { role, checked } = control;
	const number = NUMBERS.has(role);
	return {
		role: role === "text" ? undefined : role,
		"aria-label": role === "text" ? undefined : control.name,
		"aria-description": role === "text" ? undefined : control.text,
		"aria-pressed": PRESSED.has(role) ? text(checked) : undefined,
		"aria-checked": CHECKED.has(role) ? text(checked ?? false) : undefined,
		"aria-selected": text(control.selected),
		"aria-expanded": text(control.expanded),
		"aria-disabled": control.disabled ? "true" : undefined,
		"aria-modal": control.modal ? "true" : undefined,
		"aria-orientation": control.vertical ? "vertical" : undefined,
		"aria-valuenow": number ? text(control.now) : undefined,
		"aria-valuemin": number ? text(control.least) : undefined,
		"aria-valuemax": number ? text(control.most) : undefined,
		"aria-valuetext": number ? control.value : undefined,
	};
}

/** The text an element holds: what a status or alert says, or a text field or list's value. */
function words(control: Control): string {
	if (control.role === "text") return control.name ?? "";
	if (control.role === "status" || control.role === "alert") return control.text ?? "";
	return NUMBERS.has(control.role) ? "" : (control.value ?? "");
}

export class Controls {
	readonly #root: HTMLElement;
	readonly #act: Act;
	#elements = new Map<string, HTMLElement>();

	constructor(root: HTMLElement, act: Act) {
		this.#root = root;
		this.#act = act;
		root.addEventListener("click", (event) => {
			const id = (event.target as HTMLElement).dataset.control;
			// The canvas gets the pointer's clicks. One that lands here is a screen reader's.
			if (id !== undefined) this.#act(id, "click");
		});
	}

	/** Shows these controls in place of the last ones, keeping the elements of those that stay. */
	show(shown: Shown): void {
		const kept = new Map<string, HTMLElement>();
		this.#fill(
			this.#root,
			shown.controls.map((control) => this.#element(control, [0, 0], kept)),
		);
		this.#elements = kept;
		for (const [id, element] of kept) {
			if (id === shown.focus) element.setAttribute("data-focused", "");
			else element.removeAttribute("data-focused");
		}
	}

	/** Puts exactly these nodes in an element, touching nothing when they are there already. */
	#fill(parent: HTMLElement, wanted: Node[]): void {
		const same =
			wanted.length === parent.childNodes.length &&
			wanted.every((child, index) => parent.childNodes[index] === child);
		if (!same) parent.replaceChildren(...wanted);
	}

	#element(
		control: Control,
		[left, top]: [number, number],
		kept: Map<string, HTMLElement>,
	): HTMLElement {
		const element = this.#elements.get(control.id) ?? document.createElement("div");
		kept.set(control.id, element);
		element.dataset.control = control.id;
		for (const [name, value] of Object.entries(attributes(control))) {
			if (value === undefined) element.removeAttribute(name);
			else if (element.getAttribute(name) !== value) element.setAttribute(name, value);
		}
		const [x, y, width, height] = control.box ?? [left, top, 0, 0];
		const ratio = window.devicePixelRatio || 1;
		const place = [x - left, y - top, width, height].map((pixels) => `${pixels / ratio}px`);
		element.style.cssText = `position:absolute;left:${place[0]};top:${place[1]};width:${place[2]};height:${place[3]}`;
		const inside = (control.children ?? []).map((child) => this.#element(child, [x, y], kept));
		this.#fill(element, [...this.#words(element, words(control)), ...inside]);
		return element;
	}

	/** The element's own text node, kept while its text stays so that a status is read out once. */
	#words(element: HTMLElement, text: string): Node[] {
		if (text === "") return [];
		const held = element.firstChild;
		if (held?.nodeType !== Node.TEXT_NODE) return [document.createTextNode(text)];
		if (held.nodeValue !== text) held.nodeValue = text;
		return [held];
	}
}
