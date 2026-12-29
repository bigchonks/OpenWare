import { createEffect, createRoot } from "solid-js";
import { releases } from "../releases.ts";
import { router } from "../router.ts";
import { filesLabel, type HandoffFile, handoffState, handoffTargets } from "./handoff.ts";
import { type ModalOwner, modalState } from "./modal.ts";
import { sessions } from "./sessions.ts";
import { SHELL } from "./source.ts";
import { toastState } from "./toasts.ts";
import { type InstalledApp, sendToInstalled } from "./window-handoff.ts";

const NOTICE_DELAY_MS = 300;

/**
 * Does the work, with a notice when that takes long enough to notice, as a cloud download can.
 * The notice stays for as long as the work does.
 */
export async function withNotice<T>(text: string, work: () => Promise<T>): Promise<T> {
	let notice: number | undefined;
	const timer = setTimeout(() => {
		notice = toastState.show(SHELL, text, "info", { sticky: true });
	}, NOTICE_DELAY_MS);
	try {
		return await work();
	} finally {
		clearTimeout(timer);
		if (notice !== undefined) toastState.dismiss(notice);
	}
}

const loadWithNotice = (name: string, load: () => Promise<HandoffFile>) =>
	withNotice(`Getting ${name}...`, load);

/**
 * Withdraws the notice that offers a waiting file once that handoff is over: the app took or
 * refused the file, the user discarded it, or another file took its place.
 */
function withdrawWithHandoff(notice: number): void {
	const waiting = handoffState.pending();
	createRoot((dispose) => {
		createEffect(() => {
			const shown = toastState.toasts().some((toast) => toast.id === notice);
			if (shown && handoffState.pending() === waiting) return;
			toastState.dismiss(notice);
			dispose();
		});
	});
}

/**
 * Asks which app should open a file, then hands the file to it and opens it. `source` is the app
 * the file came from, left out of the choices; `load` reads the bytes once an app is chosen. If
 * the user went to another page while the file loaded, the file waits for the app and a notice
 * offers to open it, instead of the shell moving them again. The notice leaves with the handoff.
 */
export async function openWith(
	file: { name: string; source?: string },
	load: () => Promise<HandoffFile>,
): Promise<void> {
	const apps = handoffTargets(releases.tools(), file.source, file.name);
	const target = await modalState.open({ kind: "choose-app", file: file.name, apps });
	if (target === null) return;
	const chosenOn = router.path();
	try {
		handoffState.offer(target, [await loadWithNotice(file.name, load)]);
	} catch (error) {
		const reason = error instanceof Error ? ` ${error.message}` : "";
		toastState.show(SHELL, `Could not open ${file.name}.${reason}`, "error");
		return;
	}
	const open = () => router.navigate(sessions.hrefFor(target));
	if (router.path() === chosenOn) return open();
	// Already in the app: its banner says the file is ready.
	if (router.path() === `/t/${target}`) return;
	const app = apps.find((tool) => tool.id === target)?.name ?? target;
	const notice = toastState.show(SHELL, `${file.name} is ready to open in ${app}.`, "success", {
		sticky: true,
		action: { label: `Open ${app}`, run: open },
	});
	withdrawWithHandoff(notice);
}

/**
 * On the website: asks which app should open files an app sends, hands them to it and opens it
 * in this tab, which leaves the sending app. `apps` are the apps that open every file, at least
 * one. Resolves with the chosen app's name, or null when the person chose none. The move to the
 * app happens after this resolves, so the sending app still gets its answer.
 */
export async function sendWithin(
	files: readonly HandoffFile[],
	apps: Parameters<typeof handoffTargets>[0],
	session?: ModalOwner,
): Promise<string | null> {
	const request = {
		kind: "choose-app" as const,
		file: filesLabel(files),
		apps: [...apps],
		several: files.length > 1,
	};
	const target = await modalState.open(request, session);
	const app = apps.find((tool) => tool.id === target);
	if (app === undefined) return null;
	handoffState.offer(app.id, files);
	setTimeout(() => router.navigate(sessions.hrefFor(app.id)), 0);
	return app.name;
}

/** Files on their way to an installed app: how a notice names them, and how to read them. */
export interface SentFiles {
	label: string;
	several: boolean;
	load: () => Promise<readonly HandoffFile[]>;
}

/**
 * In a desktop window: sends files to another app installed on the computer, which starts with
 * them in a window of its own. With one such app the files go straight to it; with several the
 * person chooses. This window stays where it is. Resolves with the app's name, or null when the
 * person chose none, and rejects, after saying so, when the files could not be sent.
 */
export async function sendToInstalledApp(
	sent: SentFiles,
	apps: InstalledApp[],
	session?: ModalOwner,
): Promise<string | null> {
	const { label } = sent;
	const [only] = apps;
	const chosen =
		apps.length === 1 && only !== undefined
			? only.id
			: await modalState.open(
					{ kind: "choose-app", file: label, apps, several: sent.several },
					session,
				);
	const app = apps.find((candidate) => candidate.id === chosen);
	if (app === undefined) return null;
	try {
		await withNotice(`Opening ${label} in ${app.name}...`, async () =>
			sendToInstalled(app.id, await sent.load()),
		);
	} catch (error) {
		const reason = error instanceof Error ? error.message : "";
		const said = reason === "" ? "" : ` ${reason}`;
		toastState.show(SHELL, `Could not open ${label} in ${app.name}.${said}`, "error");
		throw error;
	}
	toastState.show(SHELL, `Opened ${label} in ${app.name}`, "success");
	return app.name;
}

/** The Saved notice's offer in a desktop window: one saved file to an installed app. */
export async function openWithInstalled(
	file: { name: string },
	load: () => Promise<HandoffFile>,
	apps: InstalledApp[],
): Promise<void> {
	// A failure has been said in a notice, which is all a notice's action can do with it.
	const sent = { label: file.name, several: false, load: async () => [await load()] };
	await sendToInstalledApp(sent, apps).catch(() => null);
}
