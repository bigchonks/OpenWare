import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice } from "../../model/arguments.ts";
import { begunPackage } from "../../model/begun-package.ts";
import { layOutWhole } from "../../model/chosen-pages.ts";
import type { Command, Commands } from "../../model/command.ts";
import {
	documentTemplate,
	TEMPLATE_NAMES,
	type TemplateName,
} from "../../model/document-templates.ts";
import { filesArgument } from "../../model/file-arguments.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { startedPackage } from "../../model/new-document-defaults.ts";
import { openDocument } from "../../model/open-document.ts";
import type { OfficePackage } from "../../model/package.ts";
import { pageSettings } from "../../model/pdf-settings.ts";
import { readDocumentFile } from "../../model/read-document-file.ts";
import { type SketchedSheet, sketchSheet } from "../../model/sketch-sheet.ts";
import { startDocument } from "../../model/start-document.ts";
import { templatePackage } from "../../model/template-package.ts";
import { mayReplaceDocument, requestReplacing } from "../../model/unsaved-changes.ts";
import type { Host } from "../../model/write-file.ts";
import { t } from "../../text.ts";

const FROM_GALLERY = "file.new-from-gallery";
const FROM_FILE = "file.new-from-template";

/** The files that a new document can start from. */
const TEMPLATE_FILES = [".dotx", ".docx"];

/** The package of a new document from a built-in template. */
function builtInPackage(name: TemplateName): OfficePackage {
	return templatePackage(startedPackage(), documentTemplate(name).content());
}

const newFromGallery: Command = {
	run(args) {
		const name = choice(args, "template", { choices: TEMPLATE_NAMES, usual: "Letter" });
		if (mayReplaceDocument(args)) startDocument(builtInPackage(name));
	},
};

const newFromTemplate: Command = {
	run(args) {
		const [file] = filesArgument(args);
		if (file === undefined) throw new Error(t("problem.files", { name: "files" }));
		const pack = readDocumentFile(file);
		if (mayReplaceDocument(args)) startDocument(begunPackage(pack));
	},
};

export const commands: Commands = {
	[FROM_GALLERY]: newFromGallery,
	[FROM_FILE]: newFromTemplate,
};

// The interface

/** Whether the New Document dialog is open. */
const [isChoosingTemplate, setIsChoosingTemplate] = createSignal(false);

export { isChoosingTemplate };

export function closeTemplates(): void {
	setIsChoosingTemplate(false);
}

/** Draws the first page of a new document from a built-in template. */
export async function templatePage(name: TemplateName): Promise<SketchedSheet> {
	const laidOut = await layOutWhole(openDocument(builtInPackage(name)));
	return sketchSheet(laidOut, [0], pageSettings({}));
}

/** Starts a document from a built-in template and closes the dialog, asking first whether to save unsaved changes. */
export function createFrom(session: HeadlessSession, template: TemplateName): Promise<void> {
	return requestReplacing(session, FROM_GALLERY, { template }, closeTemplates);
}

/** Starts a document from a file that the user chooses, as `createFrom` does. The dialog stays open where none is chosen, and on a problem. */
export async function browseTemplates({ openware, session }: Host): Promise<void> {
	const [file] = await openware.files.open({ accept: TEMPLATE_FILES });
	if (file === undefined) return;
	const files = [{ name: file.name, bytes: new Uint8Array(file.data) }];
	await requestReplacing(session, FROM_FILE, { files }, closeTemplates);
}

/** The New from Template item of the File menu. */
export function templatesAction(): MenuAction {
	return { label: t("templates.menu"), run: () => void setIsChoosingTemplate(true) };
}
