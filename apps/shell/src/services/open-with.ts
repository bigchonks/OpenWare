import { createEffect, createRoot } from "solid-js";
import { releases } from "../releases.ts";
import { router } from "../router.ts";
import { type HandoffFile, handoffState, handoffTargets } from "./handoff.ts";
import { modalState } from "./modal.ts";
import { SHELL } from "./source.ts";
import { toastState } from "./toasts.ts";

const NOTICE_DELAY_MS = 300;

/**
 * Reads the file, with a notice when that takes long enough to notice, as a cloud download can.
 * The notice stays for as long as the read does.
 */
async function loadWithNotice(
	name: string,
	load: () => Promise<HandoffFile>,
): Promise<HandoffFile> {
	let notice: number | undefined;
	const timer = setTimeout(() => {
		notice = toastState.show(SHELL, `Getting ${name}...`, "info", { sticky: true });
	}, NOTICE_DELAY_MS);
	try {
		return await load();
	} finally {
		clearTimeout(timer);
		if (notice !== undefined) toastState.dismiss(notice);
	}
}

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
	const apps = handoffTargets(releases.tools(), file.source);
	const target = await modalState.open({ kind: "choose-app", file: file.name, apps });
	if (target === null) return;
	const chosenOn = router.path();
	try {
		handoffState.offer(target, await loadWithNotice(file.name, load));
	} catch (error) {
		const reason = error instanceof Error ? ` ${error.message}` : "";
		toastState.show(SHELL, `Could not open ${file.name}.${reason}`, "error");
		return;
	}
	const destination = `/t/${target}`;
	const open = () => router.navigate(destination);
	if (router.path() === chosenOn) return open();
	// Already in the app: its banner says the file is ready.
	if (router.path() === destination) return;
	const app = apps.find((tool) => tool.id === target)?.name ?? target;
	const notice = toastState.show(SHELL, `${file.name} is ready to open in ${app}.`, "success", {
		sticky: true,
		action: { label: `Open ${app}`, run: open },
	});
	withdrawWithHandoff(notice);
}
