import {
	type OpenedFile,
	type OpenOptions,
	OpenwareError,
	type SaveRequest,
	type SendResult,
} from "@openware/tool-sdk";
import { releases, type ShellTool } from "../releases.ts";
import { account } from "./account.ts";
import { openCloudFile, type StoredFile, saveCloudFile } from "./cloud.ts";
import { desktopWindow } from "./desktop-window.ts";
import { freeName, inside, readDrive } from "./drive.ts";
import {
	filesLabel,
	type HandoffFile,
	handoffState,
	handoffTargets,
	typeFromName,
} from "./handoff.ts";
import { type ModalOwner, modalState, type SaveTarget } from "./modal.ts";
import {
	openWith,
	openWithInstalled,
	sendToInstalledApp,
	sendWithin,
	withNotice,
} from "./open-with.ts";
import { appSource } from "./source.ts";
import { toastState } from "./toasts.ts";
import { installedTargets } from "./window-handoff.ts";

type App = Pick<ShellTool, "id" | "name" | "project">;

function pick(input: HTMLInputElement): Promise<File[]> {
	return new Promise((resolve) => {
		input.addEventListener("change", () => resolve([...(input.files ?? [])]), { once: true });
		input.addEventListener("cancel", () => resolve([]), { once: true });
		input.click();
	});
}

async function read(file: File): Promise<OpenedFile> {
	return {
		name: file.name,
		type: file.type,
		size: file.size,
		lastModified: file.lastModified,
		data: await file.arrayBuffer(),
	};
}

const signedIn = () => account.state().status === "signed-in";

async function readStored(file: StoredFile): Promise<OpenedFile> {
	const { data, type, size, modifiedAt } = await openCloudFile(file.id);
	return { name: file.name, type, size, lastModified: modifiedAt, data };
}

/**
 * Lets the person choose files. Signed in, they come from the cloud or from this device; signed
 * out, the browser's picker opens straight away, or after a question when no recent press allows it.
 */
async function openFiles(
	app: App,
	options: OpenOptions,
	session?: ModalOwner,
): Promise<OpenedFile[]> {
	const input = document.createElement("input");
	input.type = "file";
	input.multiple = options.multiple === true;
	if (options.accept !== undefined) input.accept = options.accept.join(",");
	if (signedIn()) {
		const chosen = await modalState.open(
			{
				kind: "open-files",
				source: appSource(app),
				accept: options.accept ?? [],
				multiple: input.multiple,
				device: () => pick(input),
			},
			session,
		);
		if (chosen === null) return [];
		return chosen.from === "device"
			? Promise.all(chosen.files.map(read))
			: withNotice(`Getting ${filesLabel(chosen.files)}...`, () =>
					Promise.all(chosen.files.map(readStored)),
				);
	}
	const hasGesture = navigator.userActivation?.isActive ?? true;
	const files = hasGesture
		? await pick(input)
		: await modalState.open(
				{ kind: "choose-files", source: appSource(app), choose: () => pick(input) },
				session,
			);
	return Promise.all(files.map(read));
}

/**
 * Opens files for an app. A file handed to the app arrives straight away if the app accepts its
 * type; otherwise, or when nothing waits, the browser picker runs. `session` ties the question the
 * shell may ask first to the app's session.
 */
export async function openFilesFor(
	app: App,
	options: OpenOptions,
	session?: ModalOwner,
): Promise<OpenedFile[]> {
	const handed = handoffState.take(app.id, options.accept, options.multiple === true);
	if (handed.length === 0) return openFiles(app, options, session);
	toastState.show(appSource(app), `Opened ${filesLabel(handed)}`, "success");
	return handed;
}

/** Starts a browser download of bytes the shell holds. */
export function downloadFile(name: string, data: BlobPart, type = "application/octet-stream") {
	const url = URL.createObjectURL(new Blob([data], { type }));
	const link = document.createElement("a");
	link.href = url;
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

type Read = () => Promise<{ name: string; type: string; data: ArrayBuffer; lastModified: number }>;

/**
 * What the Saved notice offers for a file an app saved, or nothing when no other app takes it.
 * In a browser the file goes to another app of the website. In a desktop window it goes to an
 * app installed on the computer: the one there is by name, or one of several the person chooses.
 */
async function handoffAction(app: App, name: string, read: Read) {
	if (desktopWindow() === null) {
		if (handoffTargets(releases.tools(), app.id, name).length === 0) return undefined;
		return {
			label: "Open in another app",
			run: () => void openWith({ name, source: app.id }, read),
		};
	}
	const installed = await installedTargets(name);
	const [only] = installed;
	if (only === undefined) return undefined;
	return {
		label: installed.length === 1 ? `Open in ${only.name}` : "Open in another app",
		run: () => void openWithInstalled({ name }, read, installed),
	};
}

/** Files an app saves this soon after another go to the same place without asking again. */
const TOGETHER_MS = 10_000;
let last: { app: string; target: SaveTarget; at: number } | undefined;

/** Where the person wants a file. Signed out there is only this device. Null when they cancel. */
async function saveTarget(
	app: App,
	file: { name: string; size: number },
	session?: ModalOwner,
): Promise<SaveTarget | null> {
	if (!signedIn()) return { to: "device", name: file.name };
	if (last?.app === app.id && Date.now() - last.at < TOGETHER_MS) {
		const { target } = last;
		if (target.to === "device") return { to: "device", name: file.name };
		const { files } = inside(await readDrive(), target.folder);
		return { to: "cloud", name: freeName(file.name, files), folder: target.folder };
	}
	return modalState.open({ kind: "save-to", source: appSource(app), ...file }, session);
}

async function store(target: SaveTarget, blob: Blob, type: string): Promise<void> {
	if (target.to === "device") {
		downloadFile(target.name, blob, type);
		return;
	}
	const replaced = target.replaces === undefined ? {} : { id: target.replaces };
	await withNotice(`Saving ${target.name}...`, () =>
		saveCloudFile({ name: target.name, data: blob, type, ...replaced }, target.folder),
	);
	void account.refresh();
}

/**
 * Saves a file from an app where the person wants it and offers to open it in another app. False
 * when they cancel or it could not be saved, which a notice then says. The bytes stay in one Blob;
 * they are read into memory only for a handoff.
 */
export async function saveFileFor(
	app: App,
	request: SaveRequest,
	session?: ModalOwner,
): Promise<boolean> {
	const type = request.type ?? typeFromName(request.name);
	const blob = new Blob([request.data as BlobPart], { type });
	try {
		const target = await saveTarget(app, { name: request.name, size: blob.size }, session);
		if (target === null) return false;
		await store(target, blob, type);
		last = { app: app.id, target, at: Date.now() };
		const { name } = target;
		const lastModified = Date.now();
		const read: Read = async () => ({ name, type, data: await blob.arrayBuffer(), lastModified });
		const action = await handoffAction(app, name, read);
		const where = target.to === "cloud" ? " to your cloud files" : "";
		toastState.show(appSource(app), `Saved ${name}${where}`, "success", { action });
		return true;
	} catch (error) {
		const reason = error instanceof Error ? ` ${error.message}` : "";
		toastState.show(appSource(app), `Could not save ${request.name}.${reason}`, "error");
		return false;
	}
}

const NOT_SENT: SendResult = { sent: false, app: null };

async function toHandoffFile(file: SaveRequest, lastModified: number): Promise<HandoffFile> {
	const type = file.type ?? typeFromName(file.name);
	const data = await new Blob([file.data as BlobPart]).arrayBuffer();
	return { name: file.name, type, data, lastModified };
}

/**
 * Sends files an app made to another app, which opens with them. Nothing is saved on the way.
 * On the website the person always chooses the app, since it opens in this tab in the sending
 * app's place. In a desktop window the files go to an app installed on the computer: straight to
 * the only one, or to the one the person chooses.
 */
export async function sendFilesFor(
	app: App,
	sent: readonly SaveRequest[],
	session?: ModalOwner,
): Promise<SendResult> {
	const now = Date.now();
	const files = await Promise.all(sent.map((file) => toHandoffFile(file, now)));
	const names = files.map((file) => file.name);
	const [first] = names;
	const what = names.length === 1 && first !== undefined ? first : "these files";
	const none = (text: string): SendResult => {
		toastState.show(appSource(app), text, "info");
		return NOT_SENT;
	};
	if (desktopWindow() === null) {
		const apps = handoffTargets(releases.tools(), app.id, names);
		if (apps.length === 0) return none(`No other app opens ${what}.`);
		const chosen = await sendWithin(files, apps, session);
		return chosen === null ? NOT_SENT : { sent: true, app: chosen };
	}
	const installed = await installedTargets(names);
	if (installed.length === 0) return none(`No installed app opens ${what}.`);
	try {
		const sending = {
			label: filesLabel(files),
			several: files.length > 1,
			load: async () => files,
		};
		const chosen = await sendToInstalledApp(sending, installed, session);
		return chosen === null ? NOT_SENT : { sent: true, app: chosen };
	} catch (error) {
		const reason = error instanceof Error ? error.message : "The files could not be sent";
		throw new OpenwareError("INTERNAL", reason);
	}
}
