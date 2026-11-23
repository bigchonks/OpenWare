import type { CloudFile } from "@suite/tool-sdk";
import { createEffect, createSignal, For, type JSX, Show } from "solid-js";
import { formatBytes, formatDay } from "../format.ts";
import type { ShellTool } from "../releases.ts";
import { type ModalRequest, modalState } from "../services/modal.ts";
import type { AppSource } from "../services/source.ts";
import { fallbackDescription } from "./app-card.tsx";
import { AppTile } from "./app-tile.tsx";
import { restoreFocus } from "./focus.ts";
import { ChevronRightIcon, CloseIcon, FileIcon } from "./icons.tsx";

type Of<K extends ModalRequest["kind"]> = Extract<ModalRequest, { kind: K }>;

/** Marks the control that takes focus when a dialog opens. */
const initialFocus = (when: boolean) => (when ? "" : undefined);

/** The app that asked for a dialog. The shell's own dialogs have none. */
function askingApp(request: ModalRequest): AppSource | undefined {
	if (request.kind === "choose-app") return undefined;
	return request.source.from === "app" ? request.source : undefined;
}

/**
 * A dialog's panel. Every control answers the request it was drawn for, so an answer that arrives
 * after its dialog has gone cannot reach the next one. An app's request shows the app's tile and
 * name, which only the shell draws; the shell's own dialogs have no such line.
 */
function Frame(props: {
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
				<button
					type="button"
					class="button button--quiet button--icon button--small modal__close"
					aria-label="Close"
					title="Close"
					onClick={() => modalState.cancel(props.request)}
				>
					<CloseIcon />
				</button>
			</div>
			<div class="modal__body">
				<p id="modal-message">{props.description}</p>
				{props.children}
			</div>
			<div class="modal__actions">{props.actions}</div>
		</div>
	);
}

function CancelButton(props: {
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

function ConfirmBody(props: { request: Of<"confirm"> }) {
	const spec = props.request.request;
	const danger = spec.tone === "danger";
	return (
		<Frame
			request={props.request}
			title={spec.title}
			description={spec.message}
			actions={
				<>
					<CancelButton request={props.request} label={spec.cancelLabel} focus={danger} />
					<button
						type="button"
						class={`button modal__confirm ${danger ? "button--danger" : "button--primary"}`}
						data-tone={spec.tone ?? "default"}
						data-autofocus={initialFocus(!danger)}
						onClick={() => modalState.close(true, props.request)}
					>
						{spec.confirmLabel ?? "OK"}
					</button>
				</>
			}
		/>
	);
}

function ChooseFilesBody(props: { request: Of<"choose-files"> }) {
	return (
		<Frame
			request={props.request}
			title="Open files"
			description={`${props.request.source.name} wants to open files from your device.`}
			actions={
				<>
					<CancelButton request={props.request} />
					<button
						type="button"
						class="button button--primary modal__confirm"
						data-autofocus=""
						onClick={async () => modalState.close(await props.request.choose(), props.request)}
					>
						Choose files
					</button>
				</>
			}
		/>
	);
}

function CloudFileRow(props: { request: Of<"choose-cloud">; file: CloudFile; index: number }) {
	const details = `cloud-file-${props.index}`;
	return (
		<li class="cloud-file">
			<FileIcon size={18} class="cloud-file__icon" />
			<button
				type="button"
				class="cloud-file__open"
				title={props.file.name}
				aria-describedby={details}
				data-autofocus={initialFocus(props.index === 0)}
				onClick={() => modalState.close(props.file.id, props.request)}
			>
				{props.file.name}
			</button>
			<span id={details} class="cloud-file__details">
				<span>{formatBytes(props.file.size)}</span>
				<span>{formatDay(props.file.modifiedAt)}</span>
			</span>
		</li>
	);
}

function ChooseCloudBody(props: { request: Of<"choose-cloud"> }) {
	const files = props.request.files;
	return (
		<Frame
			request={props.request}
			title="Open from cloud"
			description={`Choose a file to open in ${props.request.source.name}.`}
			actions={<CancelButton request={props.request} focus={files.length === 0} />}
		>
			<Show
				when={files.length > 0}
				fallback={<p class="empty-state empty-state--compact">No cloud files yet.</p>}
			>
				<ul class="row-list cloud-files">
					<For each={files}>
						{(file, index) => <CloudFileRow request={props.request} file={file} index={index()} />}
					</For>
				</ul>
			</Show>
		</Frame>
	);
}

function AppChoice(props: { request: Of<"choose-app">; tool: ShellTool; index: number }) {
	const details = `app-choice-${props.index}`;
	return (
		<li class="app-choice">
			<AppTile name={props.tool.name} project={props.tool.project} />
			<span class="app-choice__text">
				<button
					type="button"
					class="app-choice__open"
					aria-describedby={details}
					data-autofocus={initialFocus(props.index === 0)}
					onClick={() => modalState.close(props.tool.id, props.request)}
				>
					{props.tool.name}
				</button>
				<span id={details} class="app-choice__description">
					{props.tool.description === "" ? fallbackDescription(props.tool) : props.tool.description}
				</span>
			</span>
			<ChevronRightIcon size={16} class="app-choice__arrow" />
		</li>
	);
}

function ChooseAppBody(props: { request: Of<"choose-app"> }) {
	const apps = props.request.apps;
	return (
		<Frame
			request={props.request}
			title="Open with"
			description={`Choose an app to open ${props.request.file}. The file stays in this browser.`}
			actions={<CancelButton request={props.request} focus={apps.length === 0} />}
		>
			<Show
				when={apps.length > 0}
				fallback={<p class="empty-state empty-state--compact">No other app can open files yet.</p>}
			>
				<ul class="app-choices">
					<For each={apps}>
						{(tool, index) => <AppChoice request={props.request} tool={tool} index={index()} />}
					</For>
				</ul>
			</Show>
		</Frame>
	);
}

function Body(props: { request: ModalRequest }) {
	const request = props.request;
	if (request.kind === "confirm") return <ConfirmBody request={request} />;
	if (request.kind === "choose-files") return <ChooseFilesBody request={request} />;
	if (request.kind === "choose-app") return <ChooseAppBody request={request} />;
	return <ChooseCloudBody request={request} />;
}

const [toastLayer, setToastLayer] = createSignal<HTMLElement>();

/**
 * While a dialog is open, the element inside it that holds the toasts. A modal dialog makes the
 * rest of the page inert and only its own content sits above the backdrop.
 */
export const dialogToastLayer = toastLayer;

/**
 * Renders queued modal requests in a native dialog, an app's labelled with that app. Browsers
 * return focus to the control that opened a dialog, but not into the app's frame, nor to a control
 * that has gone, such as a toast's action; then the shell returns it.
 */
export function ModalHost() {
	let dialog: HTMLDialogElement | undefined;
	let toasts: HTMLDivElement | undefined;
	let opener: Element | null = null;
	// A press and release on the backdrop cancels, like Escape; a drag out of the panel does not.
	let pressedBackdrop = false;

	createEffect(() => {
		const open = modalState.current() !== undefined;
		if (!open) {
			setToastLayer(undefined);
			if (dialog?.open === true) {
				dialog.close();
				// Checked after the dialog content goes, so focus on a removed control counts as lost.
				const returnTo = opener;
				queueMicrotask(() => restoreFocus(returnTo));
			}
			opener = null;
			return;
		}
		if (dialog?.open === false) {
			opener = document.activeElement;
			dialog.showModal();
		}
		setToastLayer(toasts);
		dialog?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
	});

	return (
		<dialog
			ref={(element) => {
				dialog = element;
			}}
			class="modal"
			data-kind={modalState.current()?.kind}
			aria-labelledby="modal-title"
			aria-describedby="modal-message"
			onCancel={(event) => {
				event.preventDefault();
				modalState.cancel();
			}}
			onPointerDown={(event) => {
				pressedBackdrop = event.target === dialog;
			}}
			onPointerUp={(event) => {
				if (pressedBackdrop && event.target === dialog) modalState.cancel();
			}}
		>
			<Show when={modalState.current()} keyed>
				{(request) => <Body request={request} />}
			</Show>
			<div ref={toasts} class="modal__toasts" />
		</dialog>
	);
}
