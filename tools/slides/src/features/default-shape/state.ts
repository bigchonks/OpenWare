import type { Command, Commands } from "../../model/command.ts";
import { type DefaultKind, setObjectDefault } from "../../model/object-defaults.ts";
import { onlySelected } from "../../model/object-selection.ts";

/** What an object is to the theme's defaults for new objects, by its kind in the state. */
const KINDS: Readonly<Record<string, DefaultKind>> = {
	shape: "shape",
	connector: "line",
	"text-box": "text-box",
};

/** The selected object and its kind, or undefined unless it is the only one and there is a default for its like. */
function chosen() {
	const object = onlySelected();
	const kind = KINDS[object?.kind ?? ""];
	return object === undefined || kind === undefined ? undefined : { object, kind };
}

/** The kind of object that the selected one can be the default for, or undefined while it can be for none. */
export function defaultKind(): DefaultKind | undefined {
	return chosen()?.kind;
}

/** A command that makes the selected object the default, and so is disabled while none of its kinds is selected. */
function settingDefault(...kinds: readonly DefaultKind[]): Command {
	const taken = () => {
		const found = chosen();
		return found !== undefined && kinds.includes(found.kind) ? found : undefined;
	};
	return {
		run() {
			const found = taken();
			if (found !== undefined) setObjectDefault(found.object, found.kind);
		},
		disabled: () => taken() === undefined,
	};
}

export const commands: Commands = {
	"shape.set-default": settingDefault("shape", "line"),
	"shape.set-default-text-box": settingDefault("text-box"),
};
