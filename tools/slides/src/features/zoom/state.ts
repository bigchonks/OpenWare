import { optionalFlag, optionalNumberFrom } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import { setViewZoom, view } from "../../model/view.ts";
import { currentZoom, fittedPercent, LEAST_ZOOM, MOST_ZOOM } from "../../model/zoom.ts";
import { t } from "../../text.ts";
import { steppedZoom } from "./logic/stepped-zoom.ts";

/** The Zoom dialog, which runs view.zoom. */
export const zoomDialog = commandDialog();

/** What the Zoom dialog shows: a zoom in per cent, and whether it is the one that fits the window. */
interface ZoomSettings {
	readonly percent: number;
	readonly fit: boolean;
}

/** The zoom that arguments ask for, where `usual` tells whether it fits when they name neither. Throws when they hold anything else. */
function askedZoom(args: Arguments, usual: boolean): ZoomSettings {
	const isFit = optionalFlag(args, "fit") ?? usual;
	const percent = optionalNumberFrom(args, "percent", {
		label: t("zoom.per-cent"),
		least: LEAST_ZOOM,
		most: MOST_ZOOM,
		problem: "problem.range",
	});
	if (percent !== undefined) return { percent: Math.round(percent), fit: false };
	return isFit
		? { percent: fittedPercent(), fit: true }
		: { percent: currentZoom().percent, fit: false };
}

/** A command that sets the zoom of the view that shows. Reading View always fits its slide. */
function onZoom(run: Command["run"]): Command {
	return { run, disabled: () => view() === "reading" };
}

const zoom: Command = {
	...onZoom((args) => {
		const { percent, fit } = askedZoom(args, true);
		setViewZoom(fit ? "fit" : percent);
	}),
	dialog: (typed) => ({ ...askedZoom(typed, currentZoom().fit) }),
};

function stepZoom(direction: 1 | -1): void {
	const stepped = steppedZoom(currentZoom().percent, direction);
	setViewZoom(Math.min(MOST_ZOOM, Math.max(LEAST_ZOOM, stepped)));
}

export const commands: Commands = {
	"view.zoom": zoom,
	"view.zoom-in": onZoom(() => stepZoom(1)),
	"view.zoom-out": onZoom(() => stepZoom(-1)),
	"view.fit": onZoom(() => setViewZoom("fit")),
};
