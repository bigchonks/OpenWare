import { slides } from "../../../model/document.ts";
import { listen } from "../../../model/listen.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { keyAction, type ShowAction } from "../logic/key-action.ts";

/** The commands of the actions that run one. */
const COMMANDS: Readonly<Record<Exclude<ShowAction, "grid" | "controls">, string>> = {
	next: "show.next",
	previous: "show.previous",
	first: "show.first",
	last: "show.last",
	black: "show.black-screen",
	white: "show.white-screen",
	end: "show.end",
};

/** The name of the slide's object at the place of an event, or undefined for an empty part of the slide or an object of its layout. */
function objectAt(target: EventTarget | null): string | undefined {
	if (!(target instanceof Element) || target.closest("[aria-hidden='true'] fieldset") !== null) {
		return undefined;
	}
	return target.closest("fieldset")?.getAttribute("aria-label") ?? undefined;
}

/** Whether a key press belongs to the button that has the focus, which it presses. */
function pressesButton({ target, key }: KeyboardEvent): boolean {
	return target instanceof HTMLButtonElement && (key === "Enter" || key === " ");
}

/** Notes the digits typed, the number of a slide to go to. Gives what answers a key, which tells whether the key was part of a number. */
function numberTyping(goTo: (slide: number) => void): (key: string) => boolean {
	let typed = "";
	return (key) => {
		const number = Number(typed);
		const isEntered = key === "Enter" && typed !== "";
		typed = /^\d$/.test(key) ? typed + key : "";
		if (isEntered && number >= 1 && number <= slides().length) goTo(number);
		return isEntered || typed !== "";
	};
}

/** The action of a key, or undefined for a key that the show does not use. A digit, and Enter after digits, go to `typeNumber`. */
function pressedAction(
	event: KeyboardEvent,
	typeNumber: (key: string) => boolean,
): ShowAction | "number" | undefined {
	const action = keyAction(event);
	const isHeld = event.ctrlKey || event.metaKey || event.altKey;
	return !isHeld && typeNumber(event.key) ? "number" : action;
}

/** Runs show.click with its arguments, and tells where a link leads that Slides cannot open. */
export type ClickShow = (args: Readonly<Record<string, string>>) => void;

/** Clicks in the show where a person did, unless that was on one of its controls. */
function clickShow(click: ClickShow, target: EventTarget | null): void {
	const isControl =
		target instanceof Element && target.closest("button, [role='toolbar']") !== null;
	if (isControl) return;
	const object = objectAt(target);
	const link =
		target instanceof Element && target.closest("[data-link]")?.getAttribute("data-link");
	click(object === undefined ? {} : { object, ...(link ? { link } : {}) });
}

/** Runs what the presenter's keys and clicks do in `region`, the running show, unless it `isPaused` by the grid of all slides. */
export function ShowInput(props: {
	session: Session;
	region: HTMLElement | undefined;
	isPaused: boolean;
	onClick: ClickShow;
	/** Goes to a slide, opens the grid, and shows or hides the controls, which are not commands of their own. */
	actions: {
		goTo: (slide: number) => void;
		openGrid: () => void;
		toggleControls: () => void;
	};
}) {
	const typeNumber = numberTyping(props.actions.goTo);
	const act = (action: ShowAction): void => {
		if (action === "grid") props.actions.openGrid();
		else if (action === "controls") props.actions.toggleControls();
		else runCommand(props.session, COMMANDS[action]);
	};
	const onKeyDown = (event: KeyboardEvent): void => {
		if (props.isPaused || pressesButton(event)) return;
		const action = pressedAction(event, typeNumber);
		if (action === undefined) return;
		event.preventDefault();
		if (action !== "number") act(action);
	};
	listen(() => props.region, "keydown", onKeyDown);
	listen(
		() => props.region,
		"click",
		({ target }) => {
			if (!props.isPaused) clickShow(props.onClick, target);
		},
	);
	return null;
}
