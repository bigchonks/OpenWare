import type { FileOffer, Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import type { Command, Commands } from "../../model/command.ts";
import {
	currentPosition,
	hasUnsavedChanges,
	openPresentation,
	presentation,
	slides,
} from "../../model/document.ts";
import { titleSlidePackage } from "../../model/new-presentation.ts";
import { runCommand } from "../../model/session.ts";
import { readPresentationFile, startPresentation } from "../../model/start-presentation.ts";
import {
	asked,
	askingSession,
	askUnsaved,
	closeUnsaved,
	mayReplace,
} from "../../model/unsaved-changes.ts";
import { view } from "../../model/view.ts";
import { t } from "../../text.ts";

/** Opens a file in place of the open presentation. Throws, leaving that one as it was, when it is no presentation. */
export function openFile(file: HeadlessFile): void {
	openPresentation(file.name, readPresentationFile(file), { fileSize: file.bytes.length });
}

/** What the status bar's Status reads. */
export function statusText(): string {
	if (presentation() === null) return "";
	if (view() === "outline") return t("status.outline");
	if (view() === "slide-master") return t("status.slide-master");
	const key = view() === "notes-page" ? "status.notes" : "status.slide";
	return t(key, { slide: currentPosition() ?? 0, count: slides().length });
}

const newPresentation: Command = {
	run(args) {
		if (mayReplace(args)) startPresentation(titleSlidePackage());
	},
};

/** What the interface's file actions work with. */
export interface Host {
	readonly openware: Openware;
	readonly session: HeadlessSession;
	/** Saves the presentation as File > Save does. Resolves with whether its file was written. */
	save(): Promise<boolean>;
}

/** The files Slides opens for editing. */
const PRESENTATIONS = [".pptx", ".potx", ".ppsx"];

/** Runs one of the interface's actions; the alert already shows any problem it met. */
async function attempt(action: () => Promise<unknown>): Promise<void> {
	await action().catch(() => undefined);
}

/** Answers the Save changes? dialog: saves first with save, and goes on with discard; cancel leaves everything as it is. */
export async function answerUnsaved(
	host: Host,
	reply: "save" | "discard" | "cancel",
): Promise<void> {
	const proceed = asked();
	closeUnsaved();
	if (proceed === null || reply === "cancel") return;
	if (reply === "save" && !(await host.save())) return;
	await attempt(proceed);
}

/** Starts a new presentation, as File > New does, asking first whether to save unsaved changes. */
export function requestNew({ session }: Host): void {
	runCommand(askingSession(session), "file.new");
}

async function chooseFile({ openware, session }: Host): Promise<void> {
	const [file] = await openware.files.open({ accept: PRESENTATIONS });
	if (file === undefined) return;
	await session.open([{ name: file.name, bytes: new Uint8Array(file.data) }]);
}

/** Opens a file the user chooses, as File > Open does, asking first whether to save unsaved changes. */
export async function requestOpen(host: Host): Promise<void> {
	if (hasUnsavedChanges()) askUnsaved(() => chooseFile(host));
	else await attempt(() => chooseFile(host));
}

/** Starts the interface: with a new presentation unless one is open, and opening what other apps offer, unless `takeOffer` takes it. */
export function startWorkspace(host: Host, takeOffer: (offer: FileOffer) => boolean): void {
	if (presentation() === null) requestNew(host);
	host.openware.files.onOffered((offer) => {
		if (!takeOffer(offer)) void requestOpen(host);
	});
}

export const commands: Commands = { "file.new": newPresentation };
