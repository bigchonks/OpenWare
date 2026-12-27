import { createSignal } from "solid-js";
import { colourInside, type DrawingContext } from "./colour.ts";
import type { Arguments } from "./command.ts";
import type { DrawnFill } from "./fill.ts";
import { gradientOf } from "./given-gradient.ts";
import { type GradientSettings, gradientSettings, type StopSettings } from "./gradient-settings.ts";
import { PATTERNS } from "./pattern-fill.ts";
import type { Session } from "./session.ts";
import { childElements, findChild, type XmlElement } from "./xml.ts";

/** What a task pane shows and changes the fill of, such as the selected shapes. */
interface Filled {
	/** The fill that the pane shows, or undefined while there is nothing to fill. */
	fill(): DrawnFill | undefined;
	/** What the fill's colours are read with. */
	colours(): DrawingContext | undefined;
	/** Whether it can be turned, and its fill with it. */
	readonly canTurn: boolean;
	/** Runs the command that fills it with a gradient, a picture or a pattern. Settings left out stay as they are. */
	setGradient(session: Session, settings: Arguments): void;
	setPicture(session: Session, settings: Arguments): void;
	setPattern(session: Session, settings: Arguments): void;
}

/** What changes a pattern: its name as commands take it, and the names of its colours. */
interface PatternChange {
	readonly pattern?: string;
	readonly foreground?: string;
	readonly background?: string;
}

/** The gradient's element, or undefined for another fill. */
function gradientElement(filled: Filled): XmlElement | undefined {
	const fill = filled.fill();
	return fill && gradientOf(fill);
}

/** The gradient as the pane shows it, or null for another fill. */
function gradientShown(filled: Filled): GradientSettings | null {
	const [gradient, colours] = [gradientElement(filled), filled.colours()];
	if (gradient === undefined || colours === undefined) return null;
	return gradientSettings(gradient, colours);
}

/** The colour that the gradient's stop at a place shows, as #RRGGBB. */
function stopHex(filled: Filled, at: number): string | undefined {
	const stop = childElements(findChild(gradientElement(filled), "a:gsLst"))[at];
	const colours = filled.colours();
	return colours && colourInside(stop, colours)?.hex;
}

/** The stops with one like that at a place after it, halfway to the next one along the gradient, or to the one before for the last. */
function withStopAfter(stops: readonly StopSettings[], at: number): StopSettings[] {
	const stop = stops[at];
	if (stop === undefined) return [...stops];
	const others = stops.filter((each) => each !== stop).map(({ position }) => position);
	const after = others.filter((position) => position >= stop.position);
	const next = after.length > 0 ? Math.min(...after) : Math.max(...others);
	const added = { ...stop, position: Math.round((stop.position + next) / 2) };
	return stops.toSpliced(at + 1, 0, added);
}

/** The colour that a stop starts with where the gradient has none. */
const FIRST_STOP = { colour: "#FFFFFF", transparency: 0 } as const;

/** The settings of a fill's gradient, picture or pattern, as a task pane shows and changes them. */
export function fillEditor(filled: Filled) {
	/** The place among the stops of the one that the pane's fields change. */
	const [chosenStop, setChosenStop] = createSignal(0);
	const stops = () => gradientShown(filled)?.stops ?? [];
	/** The place of the chosen stop, or of the last one where the gradient has fewer. */
	const selectedStop = (): number => Math.max(0, Math.min(chosenStop(), stops().length - 1));
	/** Changes the chosen stop. */
	const changeStop = (session: Session, change: Partial<StopSettings>): void => {
		const at = selectedStop();
		const changed = stops().map((stop, index) => (index === at ? { ...stop, ...change } : stop));
		filled.setGradient(session, { stops: changed });
	};
	const patternShown = () => filled.fill()?.pattern ?? null;

	return {
		...filled,
		currentGradient: () => gradientShown(filled),
		/** How the picture lies, or null for another fill. */
		layoutShown: () => filled.fill()?.layout ?? null,
		/** The pattern, or null for another fill. */
		patternShown,
		selectedStop,
		setChosenStop,
		changeStop,
		/** The colour of the chosen stop, before its brightness, as commands take it. */
		selectedStopColour: (): Pick<StopSettings, "colour" | "transparency"> =>
			stops()[selectedStop()] ?? FIRST_STOP,
		/** The colour that the chosen stop shows, as #RRGGBB. */
		selectedStopHex: () => stopHex(filled, selectedStop()),
		/** Gives the chosen stop a colour as it is, so without a brightness of its own. */
		changeStopColour(session: Session, change: Partial<StopSettings>): void {
			changeStop(session, { ...change, brightness: 0 });
		},
		/** Adds a stop after the chosen one, and chooses it. */
		addStop(session: Session): void {
			const at = selectedStop();
			filled.setGradient(session, { stops: withStopAfter(stops(), at) });
			setChosenStop(at + 1);
		},
		/** Removes the chosen stop. */
		removeStop(session: Session): void {
			filled.setGradient(session, { stops: stops().toSpliced(selectedStop(), 1) });
		},
		/** Changes the pattern, and keeps what is not given. */
		fillWithPattern(session: Session, change: PatternChange): void {
			const pattern = PATTERNS[patternShown()?.preset ?? "pct5"].name;
			filled.setPattern(session, { pattern, ...change });
		},
	};
}

export type FillEditor = ReturnType<typeof fillEditor>;
