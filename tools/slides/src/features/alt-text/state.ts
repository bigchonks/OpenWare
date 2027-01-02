import { alternativeText, isDecorative, withDecorative } from "../../model/alternative-text.ts";
import { givenText, optionalFlag } from "../../model/arguments.ts";
import { changeObjects } from "../../model/change-objects.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { withObjectAttribute } from "../../model/object-properties.ts";
import { onlySelected } from "../../model/object-selection.ts";
import { switchTaskPane } from "../../model/task-pane.ts";
import { describingText } from "../../shared/describing-text.ts";

/** What the Alt Text pane shows of the selected object. */
export interface Description {
	readonly text: string;
	readonly isDecorative: boolean;
}

/** The description of the selected object, or null unless exactly one is selected. */
export function selectedDescription(): Description | null {
	const object = onlySelected();
	if (object === undefined) return null;
	const { source } = object;
	return { text: alternativeText(source), isDecorative: isDecorative(source) };
}

function describe(args: Arguments): void {
	const text = describingText(givenText(args, "text"));
	const object = onlySelected();
	if (object === undefined || alternativeText(object.source) === text) return;
	changeObjects([{ object }], (source) =>
		withObjectAttribute(source, "descr", text === "" ? undefined : text),
	);
}

function markDecorative(args: Arguments): void {
	const on = optionalFlag(args, "on");
	const object = onlySelected();
	if (object === undefined) return;
	const isMarked = isDecorative(object.source);
	const marks = on ?? !isMarked;
	if (marks !== isMarked) changeObjects([{ object }], (source) => withDecorative(source, marks));
}

export const commands: Commands = {
	"review.alt-text-pane": { run: (args) => switchTaskPane("alt-text", args) },
	"object.alt-text": {
		run: describe,
		disabled: () => selectedDescription()?.isDecorative ?? true,
		// A description tells of the one object it was typed for.
		repeats: () => null,
	},
	"object.decorative": {
		run: markDecorative,
		disabled: () => onlySelected() === undefined,
	},
};
