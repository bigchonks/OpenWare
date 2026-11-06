import type { CloudFile, DialogRequest } from "@suite/tool-sdk";
import { createRoot, createSignal } from "solid-js";
import type { ShellTool } from "../releases.ts";

export type ModalRequest =
	| { kind: "confirm"; source: string; request: DialogRequest }
	| { kind: "choose-files"; source: string; choose: () => Promise<File[]> }
	| { kind: "choose-cloud"; source: string; files: CloudFile[] }
	| { kind: "choose-app"; source: string; file: string; apps: ShellTool[] };

export type ModalAnswer<R extends ModalRequest> = R["kind"] extends "confirm"
	? boolean
	: R["kind"] extends "choose-files"
		? File[]
		: string | null;

interface Entry {
	request: ModalRequest;
	resolve: (answer: unknown) => void;
}

/** One modal at a time. Requests wait in order, so a tool cannot stack dialogs over each other. */
export const modalState = createRoot(() => {
	const [queue, setQueue] = createSignal<Entry[]>([]);

	return {
		current: () => queue()[0]?.request,
		open<R extends ModalRequest>(request: R): Promise<ModalAnswer<R>> {
			return new Promise((resolve) => {
				setQueue((entries) => [
					...entries,
					{ request, resolve: resolve as (answer: unknown) => void },
				]);
			});
		},
		close(answer: unknown): void {
			const [head, ...rest] = queue();
			setQueue(rest);
			head?.resolve(answer);
		},
	};
});
