import type { DialogRequest } from "@openware/tool-sdk";
import { createRoot, createSignal } from "solid-js";
import type { ShellTool } from "../releases.ts";
import type { Folder, StoredFile } from "./cloud.ts";
import type { AppSource, Source } from "./source.ts";
import type { InstalledApp } from "./window-handoff.ts";

export type ModalRequest =
	| { kind: "confirm"; source: Source; request: DialogRequest }
	| { kind: "choose-files"; source: AppSource; choose: () => Promise<File[]> }
	| {
			kind: "open-files";
			source: AppSource;
			accept: string[];
			multiple: boolean;
			/** Shows the device's own picker. Left out, only cloud files are offered. */
			device?: () => Promise<File[]>;
	  }
	| { kind: "save-to"; source: AppSource; name: string; size: number }
	| { kind: "move-to"; name: string; folders: Folder[]; from: string | null; moving?: string }
	| { kind: "name"; title: string; label: string; value: string; confirmLabel: string }
	| { kind: "preview"; file: StoredFile }
	| { kind: "share"; document: { id: string; title: string; tool: string } }
	| { kind: "choose-app"; file: string; apps: (ShellTool | InstalledApp)[]; several?: boolean }
	| { kind: "sign-in"; view: AuthView }
	| { kind: "window-sign-in" }
	| { kind: "window-about" };

/**
 * What the sign-in panel shows: signing in, creating an account, the code that confirms its address,
 * or the two steps of a password reset.
 */
export type AuthView = "sign-in" | "sign-up" | "verify" | "reset" | "new-password";

/** Files chosen to be opened: from this device, or from the cloud, not read yet. */
export type ChosenFiles =
	| { from: "device"; files: File[] }
	| { from: "cloud"; files: StoredFile[] };

/** Where a file is to be saved. `replaces` is the id of the cloud file it takes the place of. */
export type SaveTarget =
	| { to: "device"; name: string }
	| { to: "cloud"; name: string; folder: string | null; replaces?: string };

interface Answers {
	confirm: boolean;
	"sign-in": boolean;
	"window-sign-in": boolean;
	"window-about": boolean;
	"choose-files": File[];
	"choose-app": string | null;
	"open-files": ChosenFiles | null;
	"save-to": SaveTarget | null;
	"move-to": { folder: string | null } | null;
	name: string | null;
	preview: null;
	share: null;
}

export type ModalAnswer<R extends ModalRequest> = Answers[R["kind"]];

/** Marks the requests of one app session, so they leave the queue when the session ends. */
export type ModalOwner = object;

interface Entry {
	request: ModalRequest;
	owner: ModalOwner | undefined;
	resolve: (answer: unknown) => void;
}

/** The answer a request gets when it is closed without a choice. */
function cancelValue(request: ModalRequest): unknown {
	const yesOrNo = ["confirm", "sign-in", "window-sign-in", "window-about"];
	if (yesOrNo.includes(request.kind)) return false;
	if (request.kind === "choose-files") return [];
	return null;
}

/** One modal at a time. Requests wait in order, so a tool cannot stack dialogs over each other. */
export const modalState = createRoot(() => {
	const [queue, setQueue] = createSignal<Entry[]>([]);
	const ended = new WeakSet<ModalOwner>();

	/** Answers the request on screen. An answer meant for a request that already left is dropped. */
	function close(answer: unknown, request?: ModalRequest): void {
		const [head, ...rest] = queue();
		if (head === undefined || (request !== undefined && head.request !== request)) return;
		setQueue(rest);
		head.resolve(answer);
	}

	return {
		current: () => queue()[0]?.request,
		/** Whether `request` is on screen or waits its turn. */
		pending: (request: ModalRequest) => queue().some((entry) => entry.request === request),
		/** Queues a request. One from an app session that has ended is cancelled at once. */
		open<R extends ModalRequest>(request: R, owner?: ModalOwner): Promise<ModalAnswer<R>> {
			if (owner !== undefined && ended.has(owner)) {
				return Promise.resolve(cancelValue(request) as ModalAnswer<R>);
			}
			return new Promise((resolve) => {
				setQueue((entries) => [
					...entries,
					{ request, owner, resolve: resolve as (answer: unknown) => void },
				]);
			});
		},
		close,
		/** Closes the request on screen without a choice, or `request` if it is still on screen. */
		cancel(request?: ModalRequest): void {
			const target = request ?? queue()[0]?.request;
			if (target !== undefined) close(cancelValue(target), target);
		},
		/** Cancels every request of an app session, shown or waiting, and any it makes later. */
		cancelFor(owner: ModalOwner): void {
			ended.add(owner);
			const cancelled = queue().filter((entry) => entry.owner === owner);
			if (cancelled.length === 0) return;
			setQueue((entries) => entries.filter((entry) => entry.owner !== owner));
			for (const entry of cancelled) entry.resolve(cancelValue(entry.request));
		},
	};
});
