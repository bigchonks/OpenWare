import { toastState } from "../../services/toasts.ts";
import { DownloadIcon, FileIcon, HandoffIcon, TrashIcon } from "../icons.tsx";

/** Runs a file action and reports a failure as an error toast from the shell. */
export function attempt(failure: string, action: () => Promise<void>): void {
	action().catch((error: unknown) => {
		const reason = error instanceof Error ? ` ${error.message}` : "";
		toastState.show("Suite", `${failure}.${reason}`, "error");
	});
}

/** A file's name cell. `meta` repeats the size and date under the name where columns are hidden. */
export function FileName(props: { name: string; meta: string }) {
	return (
		<span class="file-name">
			<FileIcon size={18} class="file-name__icon" />
			<span class="file-name__text">
				<span class="file-name__label">{props.name}</span>
				<span class="file-name__meta">{props.meta}</span>
			</span>
		</span>
	);
}

/** A file row's actions. On narrow screens Download and Delete shrink to icons; each name ends with the file. */
export function FileActions(props: {
	name: string;
	onOpenWith: () => void;
	onDownload: () => void;
	onDelete: () => void;
}) {
	return (
		<div class="file-actions">
			<button
				type="button"
				class="button button--small button--secondary"
				onClick={() => props.onOpenWith()}
			>
				<HandoffIcon />
				<span class="file-actions__label">Open with</span>
				<span class="visually-hidden"> {props.name}</span>
			</button>
			<button
				type="button"
				class="button button--small button--quiet"
				onClick={() => props.onDownload()}
			>
				<DownloadIcon />
				<span class="file-actions__label">Download</span>
				<span class="visually-hidden"> {props.name}</span>
			</button>
			<button
				type="button"
				class="button button--small button--quiet file-actions__delete"
				onClick={() => props.onDelete()}
			>
				<TrashIcon />
				<span class="file-actions__label">Delete</span>
				<span class="visually-hidden"> {props.name}</span>
			</button>
		</div>
	);
}

/**
 * After a delete removes a row, focus goes to the Delete button now in its place, else the one
 * before it, else the panel, instead of falling back to the page.
 */
export function focusAfterDelete(panelId: string, index: number): void {
	requestAnimationFrame(() => {
		const panel = document.getElementById(panelId);
		const buttons = panel?.querySelectorAll<HTMLButtonElement>(".file-actions__delete");
		(buttons?.[index] ?? buttons?.[index - 1] ?? panel)?.focus();
	});
}

export const fileCount = (count: number) => `${count} ${count === 1 ? "file" : "files"}`;
