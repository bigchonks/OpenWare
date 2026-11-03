import { createEffect, For, type JSX, Show } from "solid-js";
import { type ModalRequest, modalState } from "../services/modal.ts";

type Of<K extends ModalRequest["kind"]> = Extract<ModalRequest, { kind: K }>;

function cancelValue(request: ModalRequest | undefined): unknown {
	if (request?.kind === "confirm") return false;
	if (request?.kind === "choose-files") return [];
	return null;
}

const cancel = () => modalState.close(cancelValue(modalState.current()));

function Frame(props: {
	source: string;
	title: string;
	cancelLabel?: string;
	children: JSX.Element;
}) {
	return (
		<>
			<p class="modal__source">Request from {props.source}</p>
			<h2 id="modal-title">{props.title}</h2>
			{props.children}
			<div class="modal__actions">
				<button type="button" onClick={cancel}>
					{props.cancelLabel ?? "Cancel"}
				</button>
			</div>
		</>
	);
}

function ConfirmBody(props: { request: Of<"confirm"> }) {
	const spec = () => props.request.request;
	return (
		<Frame
			source={props.request.source}
			title={spec().title}
			cancelLabel={spec().cancelLabel ?? "Cancel"}
		>
			<p>{spec().message}</p>
			<button
				type="button"
				class="modal__confirm"
				data-tone={spec().tone ?? "default"}
				onClick={() => modalState.close(true)}
			>
				{spec().confirmLabel ?? "OK"}
			</button>
		</Frame>
	);
}

function ChooseFilesBody(props: { request: Of<"choose-files"> }) {
	return (
		<Frame source={props.request.source} title="Open files">
			<p>{props.request.source} wants to open files from your device.</p>
			<button
				type="button"
				class="modal__confirm"
				onClick={async () => modalState.close(await props.request.choose())}
			>
				Choose files
			</button>
		</Frame>
	);
}

function ChooseCloudBody(props: { request: Of<"choose-cloud"> }) {
	return (
		<Frame source={props.request.source} title="Open from cloud">
			<Show when={props.request.files.length > 0} fallback={<p>No cloud files yet.</p>}>
				<ul class="modal__files">
					<For each={props.request.files}>
						{(file) => (
							<li>
								<button type="button" onClick={() => modalState.close(file.id)}>
									{file.name}
								</button>
							</li>
						)}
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
	return <ChooseCloudBody request={request} />;
}

/** Renders queued modal requests in a native dialog, labelled with the tool that asked. */
export function ModalHost() {
	let dialog: HTMLDialogElement | undefined;

	createEffect(() => {
		const open = modalState.current() !== undefined;
		if (open && dialog?.open === false) dialog.showModal();
		if (!open && dialog?.open === true) dialog.close();
	});

	return (
		<dialog
			ref={(element) => {
				dialog = element;
			}}
			class="modal"
			aria-labelledby="modal-title"
			onCancel={(event) => {
				event.preventDefault();
				cancel();
			}}
		>
			<Show when={modalState.current()} keyed>
				{(request) => <Body request={request} />}
			</Show>
		</dialog>
	);
}
