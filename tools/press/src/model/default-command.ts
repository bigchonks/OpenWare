import { choice, optionalSettings } from "./arguments.ts";
import { type Arguments, type Command, Question } from "./command.ts";
import { applyEdit, currentDocument, selection } from "./document.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";

/** The documents that a default can be set for. */
export const SCOPES = ["document", "new-documents"] as const;

export type Scope = (typeof SCOPES)[number];

/** What a dialog's Set As Default does with its settings. */
interface DefaultSettings {
	/** What Undo calls it. */
	name(): string;
	/** What it asks where no scope is given. */
	question(): string;
	/** The settings that become the default once some are typed into the dialog. */
	settingsOf(typed: Arguments): Arguments;
	/** The document's package with settings in its Normal style. */
	give(document: OpenDocument, settings: Arguments): OfficePackage;
	/** Has new documents start with settings. */
	keep(settings: Arguments): Promise<void>;
	disabled(): boolean;
}

/** The command of a dialog's Set As Default, which puts settings into Normal as one step of Undo. */
export function defaultCommand(defaults: DefaultSettings): Command {
	const setNormal = (settings: Arguments): void =>
		applyEdit({
			name: defaults.name(),
			pack: defaults.give(currentDocument(), settings),
			selection: selection(),
			repeat: () => setNormal(settings),
		});
	return {
		async run(args) {
			const settings = defaults.settingsOf(optionalSettings(args, "settings") ?? {});
			const scope = choice(args, "scope", { choices: SCOPES, usual: undefined });
			if (scope === undefined) throw new Question(defaults.question());
			setNormal(settings);
			if (scope === "new-documents") await defaults.keep(settings);
		},
		disabled: () => defaults.disabled(),
	};
}
