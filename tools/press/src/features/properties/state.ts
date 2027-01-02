import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { optionalText } from "../../model/arguments.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { acceptDialog, type CommandState } from "../../model/command-actions.ts";
import { coreProperty, withCoreProperties } from "../../model/core-properties.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { cleanText } from "../../model/edit-inline.ts";
import { extendedProperty, withExtendedProperties } from "../../model/extended-properties.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { documentStatistics } from "../../model/statistics.ts";
import { t } from "../../text.ts";

const PROPERTIES = "file.properties";
const STATISTICS = "file.statistics";

/** The properties in docProps/core.xml, by what the command calls them. */
const CORE = {
	title: "dc:title",
	subject: "dc:subject",
	author: "dc:creator",
	category: "cp:category",
	tags: "cp:keywords",
	comments: "dc:description",
	status: "cp:contentStatus",
} as const;

/** Those in docProps/app.xml. */
const EXTENDED = { manager: "Manager", company: "Company" } as const;

/** The properties in the order of the dialog. */
export const PROPERTY_NAMES = [
	...(["title", "subject", "author", "manager", "company"] as const),
	...(["category", "tags", "status", "comments"] as const),
];

export type PropertyName = (typeof PROPERTY_NAMES)[number];

type DocumentProperties = Readonly<Record<PropertyName, string>>;

/** The properties that arguments give, without the characters that a file cannot hold. */
function givenProperties(args: Arguments): Partial<DocumentProperties> {
	const given = PROPERTY_NAMES.flatMap((name) => {
		const text = optionalText(args, name);
		return text === undefined
			? []
			: [
					[
						name,
						cleanText(text)
							.replace(/[\v\f]/g, " ")
							.trim(),
					],
				];
	});
	return Object.fromEntries(given);
}

/** The properties of the document, with those that are typed in place of theirs. */
export function shownProperties(typed: Arguments = {}): DocumentProperties {
	const { pack } = currentDocument();
	const [core, extended] = [
		(name: keyof typeof CORE) => coreProperty(pack, CORE[name]),
		(name: keyof typeof EXTENDED) => extendedProperty(pack, EXTENDED[name]),
	];
	return {
		...{ title: core("title"), subject: core("subject"), author: core("author") },
		...{ manager: extended("manager"), company: extended("company") },
		...{ category: core("category"), tags: core("tags"), comments: core("comments") },
		status: core("status"),
		...givenProperties(typed),
	};
}

/** What the given properties put in the elements that `names` has for them. */
function elementsOf(
	given: Partial<DocumentProperties>,
	names: Partial<Record<PropertyName, string>>,
): Record<string, string> {
	const set = PROPERTY_NAMES.flatMap((name) => {
		const [element, value] = [names[name], given[name]];
		return element === undefined || value === undefined ? [] : [[element, value]];
	});
	return Object.fromEntries(set);
}

/** Sets the properties given as one step of Undo, which is none where they are as they were. */
function setProperties(given: Partial<DocumentProperties>): void {
	const { pack } = currentDocument();
	const changed = withExtendedProperties(
		withCoreProperties(pack, elementsOf(given, CORE)),
		elementsOf(given, EXTENDED),
	);
	if (changed === pack) return;
	applyEdit({
		name: t("properties.heading"),
		pack: changed,
		selection: selection(),
		repeat: () => setProperties(given),
	});
}

export const commands: Commands = {
	[PROPERTIES]: {
		run: (args) => setProperties(givenProperties(args)),
		disabled: isReadOnly,
		dialog: (typed) => ({ ...shownProperties(typed) }),
	},
	[STATISTICS]: { run: () => documentStatistics() },
};

// The interface

const [isShowingProperties, setIsShowingProperties] = createSignal(false);

/** Whether the Properties dialog is open. */
export { isShowingProperties };

export function closeProperties(): void {
	setIsShowingProperties(false);
}

/** Sets the properties changed in the dialog and closes it. */
export function acceptProperties(session: HeadlessSession, typed: Arguments): Promise<void> {
	return acceptDialog(session, PROPERTIES, typed, closeProperties);
}

/** The item of the File menu that opens the Properties dialog. */
export function propertiesAction({ disabled }: Pick<CommandState, "disabled">): MenuAction {
	return {
		label: t("properties.heading"),
		disabled: disabled.includes(PROPERTIES),
		run: () => setIsShowingProperties(true),
	};
}
