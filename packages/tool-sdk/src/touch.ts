/** How long a finger rests before it counts as a right-click. Longer than the time a browser with
 * a long press of its own takes, so that such a browser comes first. */
const LONG_PRESS_MS = 650;
/** How far a finger may slip, in pixels, and still rest. */
const SLIP = 10;

const EDITABLE = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

interface Press {
	readonly target: Element;
	readonly x: number;
	readonly y: number;
	readonly timer: ReturnType<typeof setTimeout>;
}

/**
 * What every tool gets on a touch screen, whatever its interface: a long press opens the
 * right-click menu, which iPhones send no event for, and the open menu bar closes once an item in
 * it ran. Text being edited keeps the browser's long press, which selects words. A finger never
 * hovers, so a submenu opens on the tap itself and nothing moves under the finger before it.
 */
export function followTouch(page: Document): void {
	ignoreHover(page);
	longPress(page);
	closeMenuBar(page);
}

const HOVER = ["over", "enter", "out", "leave"];

/** Browsers send a finger's touch as a pointer that enters, and then as a mouse that does. */
function ignoreHover(page: Document): void {
	let finger = false;
	const follow = (event: PointerEvent) => {
		finger = event.pointerType === "touch";
	};
	const stop = (event: Event) => {
		if (event instanceof PointerEvent) follow(event);
		if (finger) event.stopImmediatePropagation();
	};
	const first = { capture: true, passive: true };
	page.addEventListener("pointerdown", follow, first);
	page.addEventListener("pointermove", follow, first);
	for (const name of HOVER) {
		page.addEventListener(`pointer${name}`, stop, first);
		page.addEventListener(`mouse${name}`, stop, first);
	}
}

function longPress(page: Document): void {
	let press: Press | null = null;
	let opened = false;

	const release = () => {
		if (press !== null) clearTimeout(press.timer);
		press = null;
	};
	const open = ({ target, x, y }: Press) => {
		press = null;
		const event = new MouseEvent("contextmenu", {
			bubbles: true,
			cancelable: true,
			composed: true,
			button: 2,
			clientX: x,
			clientY: y,
		});
		// A tool that shows a menu prevents the browser's. Lifting the finger then clicks nothing.
		opened = !target.dispatchEvent(event);
	};

	page.addEventListener("pointerdown", (event) => {
		release();
		opened = false;
		const { target, clientX: x, clientY: y } = event;
		if (event.pointerType !== "touch" || !event.isPrimary) return;
		if (!(target instanceof Element) || target.closest(EDITABLE) !== null) return;
		const timer = setTimeout(() => press !== null && open(press), LONG_PRESS_MS);
		press = { target, x, y, timer };
	});
	page.addEventListener("pointermove", (event) => {
		if (press === null) return;
		if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > SLIP) release();
	});
	for (const end of ["pointerup", "pointercancel", "scroll"]) {
		page.addEventListener(end, release, { capture: true, passive: true });
	}
	page.addEventListener("contextmenu", (event) => event.isTrusted && release(), { capture: true });
	page.addEventListener(
		"click",
		(event) => {
			if (!opened) return;
			opened = false;
			event.preventDefault();
			event.stopPropagation();
		},
		{ capture: true },
	);
}

const OPEN_MENU_BAR = ".menu-bar:popover-open";
const RUNS = "[role^='menuitem']:not([aria-haspopup])";

function closeMenuBar(page: Document): void {
	const close = () => page.querySelector<HTMLElement>(OPEN_MENU_BAR)?.hidePopover();
	page.addEventListener("click", ({ target }) => {
		if (!(target instanceof Element) || target.closest(RUNS)?.closest(".menu-bar") == null) return;
		// After the tool has handled the click, which may have opened a dialog.
		setTimeout(close);
	});
	page.defaultView
		?.matchMedia("(min-width: 720px) and (min-height: 480px)")
		.addEventListener("change", close);
}
