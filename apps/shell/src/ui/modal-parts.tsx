import { type JSX, Show } from "solid-js";
import { type ModalRequest, modalState } from "../services/modal.ts";
import type { AppSource } from "../services/source.ts";
import { AppTile } from "./app-tile.tsx";
import { CloseIcon } from "./icons.tsx";

export type Of<K extends ModalRequest["kind"]> = Extract<ModalRequest, { kind: K }>;

/** Marks the control that takes focus when a dialog opens. */
export const initialFocus = (when: boolean) => (when ? "" : undefined);

/** The app that asked for a dialog. The shell's own dialogs have none. */
function askingApp(request: ModalRequest): AppSource | undefined {
	if (!("source" in request)) return undefined;
	return request.source.from === "app" ? request.source : undefined;
}

/**
 * A dialog's panel. Every control answers the request it was drawn for, so an answer that arrives
 * after its dialog has gone cannot reach the next one. An app's request shows the app's tile and
 * name, which only the shell draws; the shell's own dialogs have no such line.
 */
export function Frame(props: {
	request: ModalRequest;
	title: string;
	description: string;
	actions: JSX.Element;
	children?: JSX.Element;
}) {
	return (
		<div class="modal__panel">
			<div class="modal__header">
				<div class="modal__heading">
					<h2 id="modal-title">{props.title}</h2>
					<Show when={askingApp(props.request)}>
						{(app) => (
							<p class="modal__source">
								<AppTile name={app().name} project={app().project} size="small" />
								Request from {app().name}
							</p>
						)}
					</Show>
				</div>
				<CloseButton request={props.request} />
			</div>
			<div class="modal__body">
				<p id="modal-message">{props.description}</p>
				{props.children}
			</div>
			<div class="modal__actions">{props.actions}</div>
		</div>
	);
}

export function CloseButton(props: { request: ModalRequest }) {
	return (
		<button
			type="button"
			class="button button--quiet button--icon button--small modal__close"
			aria-label="Close"
			title="Close"
			onClick={() => modalState.cancel(props.request)}
		>
			<CloseIcon />
		</button>
	);
}

export function CancelButton(props: {
	request: ModalRequest;
	label?: string | undefined;
	focus?: boolean;
}) {
	return (
		<button
			type="button"
			class="button button--secondary"
			data-autofocus={initialFocus(props.focus === true)}
			onClick={() => modalState.cancel(props.request)}
		>
			{props.label ?? "Cancel"}
		</button>
	);
}
