import { releases } from "../releases.ts";
import { router } from "../router.ts";
import { type HandoffFile, handoffState, handoffTargets } from "./handoff.ts";
import { modalState } from "./modal.ts";
import { toastState } from "./toasts.ts";

const NOTICE_DELAY_MS = 300;

/** Reads the file, with a notice when that takes long enough to notice, as a cloud download can. */
async function loadWithNotice(
	name: string,
	load: () => Promise<HandoffFile>,
): Promise<HandoffFile> {
	let notice: number | undefined;
	const timer = setTimeout(() => {
		notice = toastState.show("Suite", `Getting ${name}...`, "info");
	}, NOTICE_DELAY_MS);
	try {
		return await load();
	} finally {
		clearTimeout(timer);
		if (notice !== undefined) toastState.dismiss(notice);
	}
}

/**
 * Asks which app should open a file, then hands the file to it and opens it. `source` is the app
 * the file came from, left out of the choices; `load` reads the bytes once an app is chosen.
 */
export async function openWith(
	file: { name: string; source?: string },
	load: () => Promise<HandoffFile>,
): Promise<void> {
	const apps = handoffTargets(releases.tools(), file.source);
	const target = await modalState.open({
		kind: "choose-app",
		source: "Suite",
		file: file.name,
		apps,
	});
	if (target === null) return;
	try {
		handoffState.offer(target, await loadWithNotice(file.name, load));
	} catch (error) {
		const reason = error instanceof Error ? ` ${error.message}` : "";
		toastState.show("Suite", `Could not open ${file.name}.${reason}`, "error");
		return;
	}
	router.navigate(`/t/${target}`);
}
