import type { HeadlessSession, PressZoom } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { choice } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { percentOf, shownZoom } from "../../model/shown-zoom.ts";
import { showView, view } from "../../model/view.ts";
import {
	chooseZoom,
	FULL_ZOOM,
	LEAST_ZOOM,
	MOST_ZOOM,
	withinZooms,
	type ZoomChoice,
	type ZoomFit,
} from "../../model/zoom.ts";
import { t } from "../../text.ts";
import { steppedZoom } from "./logic/stepped-zoom.ts";

const ZOOM = "view.zoom";
const IN = "view.zoom-in";
const OUT = "view.zoom-out";
const FULL = "view.zoom-100";
const ONE = "view.one-page";
const MANY = "view.multiple-pages";
const WIDTH = "view.page-width";

const FITS: readonly ZoomFit[] = ["none", "page-width", "text-width", "whole-page", "many-pages"];

/** The most pages that Many pages shows beside each other, and rows of them. */
export const MOST_ACROSS = 8;
export const MOST_DOWN = 4;

/** The pages that Many pages shows at first. */
const USUAL_PAGES = { across: 2, down: 1 };

// What a zoom is set to

/** A number between two that an argument holds, or `usual` when it is left out. Throws when it holds anything else. */
function numberBetween(value: unknown, usual: number, [least, most]: readonly [number, number]) {
	if (value === undefined) return usual;
	if (typeof value === "number" && value >= least && value <= most) return Math.round(value);
	throw new Error(t("problem.number-between", { least, most }));
}

/** The zoom that arguments ask for, those left out as `usual` has them. A percentage given goes before a fit. */
function zoomAsked(args: Arguments, usual: PressZoom): ZoomChoice {
	const fit = choice(args, "fit", { choices: FITS, usual: usual.fit });
	const percent = numberBetween(args.percent, usual.percent, [LEAST_ZOOM, MOST_ZOOM]);
	const across = numberBetween(args.across, usual.across, [1, MOST_ACROSS]);
	const down = numberBetween(args.down, usual.down, [1, MOST_DOWN]);
	if (fit === "none" || args.percent !== undefined) return { fit: "none", percent };
	return fit === "many-pages" ? { fit, across, down } : { fit };
}

/** Zooms the view that is shown. Only Print Layout shows whole pages, so that is gone to for them. */
function zoomTo(next: ZoomChoice): void {
	batch(() => {
		if (next.fit === "whole-page" || next.fit === "many-pages") showView("print-layout");
		chooseZoom(view(), next);
	});
}

/** What the Zoom dialog opens with. */
export function openingZoom(): PressZoom {
	const zoom = shownZoom();
	return zoom.fit === "many-pages" ? zoom : { ...zoom, ...USUAL_PAGES };
}

/** What the Zoom dialog shows once `typed` is set in it: Per cent tells what a fit comes to. */
export function zoomSettings(typed: Arguments): PressZoom {
	const opening = openingZoom();
	const asked = zoomAsked(typed, opening);
	const pages = {
		across: numberBetween(typed.across, opening.across, [1, MOST_ACROSS]),
		down: numberBetween(typed.down, opening.down, [1, MOST_DOWN]),
	};
	return { fit: asked.fit, percent: percentOf(asked), ...pages };
}

// The commands

const zoom: Command = {
	run: (args) => zoomTo(zoomAsked(args, { fit: "none", percent: FULL_ZOOM, ...USUAL_PAGES })),
	dialog: (typed) => ({ ...zoomSettings(typed) }),
};

/** Zooms to the next multiple of 10 per cent, as far as there is one. */
function step(direction: "in" | "out"): void {
	const percent = withinZooms(steppedZoom(shownZoom().percent, direction));
	zoomTo({ fit: "none", percent });
}

export const commands: Commands = {
	[ZOOM]: zoom,
	[IN]: { run: () => step("in") },
	[OUT]: { run: () => step("out") },
	[FULL]: { run: () => zoomTo({ fit: "none", percent: FULL_ZOOM }) },
	[ONE]: { run: () => zoomTo({ fit: "whole-page" }) },
	[MANY]: { run: () => zoomTo({ fit: "many-pages", ...USUAL_PAGES }) },
	[WIDTH]: { run: () => zoomTo({ fit: "page-width" }) },
};

// The interface

/** Whether the Zoom dialog is open. */
const [zooming, setZooming] = createSignal(false);

export { zooming };

export function closeZoom(): void {
	setZooming(false);
}

/** Zooms as the dialog asks, which stays open on a problem. */
export async function acceptZoom(session: HeadlessSession, settings: PressZoom): Promise<void> {
	const { fit, percent, across, down } = settings;
	const args = fit === "none" ? { fit, percent } : { fit, across, down };
	try {
		await session.run(ZOOM, args);
		closeZoom();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}

export function zoomToPercent(session: HeadlessSession, percent: number): void {
	void runCommand(session, ZOOM, { percent });
}

/** What the View menu's Zoom submenu, the status bar and the keys run. */
export function zoomActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const keys = {
		zoomIn: plain(IN, t("zoom.in"), "Ctrl+="),
		zoomOut: plain(OUT, t("zoom.out"), "Ctrl+-"),
		full: plain(FULL, t("zoom.percent", { percent: FULL_ZOOM }), "Ctrl+0"),
	};
	const settings: MenuAction = { label: t("zoom.settings"), run: () => setZooming(true) };
	const menu: MenuAction = {
		label: t("zoom.title"),
		submenu: [
			...[keys.zoomIn, keys.zoomOut, keys.full],
			plain(ONE, t("zoom.one-page")),
			plain(MANY, t("zoom.multiple-pages")),
			plain(WIDTH, t("zoom.page-width-menu")),
			settings,
		],
	};
	return { keys, menu, settings };
}

/** How far a wheel turns for one step, in pixels. A touchpad's pinch turns it by a few at a time. */
const PIXELS_PER_STEP = 50;

/** How many pixels a wheel that counts in lines or pages turns for each of them. */
const UNIT_PIXELS: Readonly<Record<number, number>> = { 0: 1, 1: 33, 2: 800 };

/** Zooms with Ctrl, or Command on macOS, and the mouse wheel, in place of the browser's own zoom. */
export function wheelZoom(session: HeadlessSession) {
	let turned = 0;
	const handleEvent = (event: WheelEvent) => {
		if (!event.ctrlKey && !event.metaKey) return;
		event.preventDefault();
		turned += event.deltaY * (UNIT_PIXELS[event.deltaMode] ?? 1);
		if (Math.abs(turned) < PIXELS_PER_STEP) return;
		const next = steppedZoom(shownZoom().percent, turned < 0 ? "in" : "out");
		turned = 0;
		zoomToPercent(session, withinZooms(next));
	};
	return { handleEvent, passive: false };
}

/** Two fingers on the pages: how far apart they are and the point between them, in CSS pixels. */
interface Fingers {
	readonly apart: number;
	readonly x: number;
	readonly y: number;
}

function fingersOf({ touches }: TouchEvent): Fingers | undefined {
	const [one, other] = touches;
	if (one === undefined || other === undefined) return undefined;
	return {
		apart: Math.hypot(one.clientX - other.clientX, one.clientY - other.clientY),
		x: (one.clientX + other.clientX) / 2,
		y: (one.clientY + other.clientY) / 2,
	};
}

/** How much farther or less apart two fingers go before they zoom, as a share: until then they only scroll. */
const PINCH_START = 0.1;

/** Zooms the pages as two fingers go apart or together, and scrolls them along with both. */
export function pinchZoom(session: HeadlessSession) {
	let start: (Fingers & { readonly percent: number }) | undefined;
	let last: Fingers | undefined;
	let isZooming = false;
	const press = (event: TouchEvent) => {
		last = fingersOf(event);
		start = last && { ...last, percent: shownZoom().percent };
		isZooming = false;
	};
	const zoom = ({ apart }: Fingers) => {
		if (start === undefined) return;
		const ratio = apart / Math.max(1, start.apart);
		isZooming ||= Math.abs(ratio - 1) > PINCH_START;
		const percent = withinZooms(Math.round(start.percent * ratio));
		if (isZooming && percent !== shownZoom().percent) zoomToPercent(session, percent);
	};
	const move = (event: TouchEvent & { currentTarget: HTMLElement }) => {
		const now = fingersOf(event);
		if (now === undefined || last === undefined) return;
		event.preventDefault();
		const pages = event.currentTarget.querySelector("[role='textbox']");
		pages?.scrollBy(last.x - now.x, last.y - now.y);
		last = now;
		zoom(now);
	};
	return { press, move: { handleEvent: move, passive: false } };
}
