import { createEffect, createSignal, For, Show } from "solid-js";
import { inOpenwareApp } from "../services/desktop-window.ts";
import { type ModalRequest, modalState } from "../services/modal.ts";
import { program } from "../services/window-program.ts";
import { windowSignIn } from "../services/window-sign-in.ts";
import { FormError, SignIn } from "./account/sign-in.tsx";
import { fallbackDescription } from "./app-card.tsx";
import { AppTile } from "./app-tile.tsx";
import { MoveToBody, NameBody, PreviewBody } from "./files/file-dialogs.tsx";
import { OpenFilesBody } from "./files/open-files.tsx";
import { SaveToBody } from "./files/save-to.tsx";
import { restoreFocus } from "./focus.ts";
import { ChevronRightIcon } from "./icons.tsx";
import { CancelButton, CloseButton, Frame, initialFocus, type Of } from "./modal-parts.tsx";
import { ShareBody } from "./share-dialog.tsx";
import { WindowAbout, WindowAboutActions } from "./window-about.tsx";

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

type Choosable = Of<"choose-app">["apps"][number];

/** What the dialog says under an app's name. */
function choiceDescription(app: Choosable): string {
	if ("installed" in app) return "Installed on this computer.";
	return app.description === "" ? fallbackDescription(app) : app.description;
}

function AppChoice(props: { request: Of<"choose-app">; tool: Choosable; index: number }) {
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
					{choiceDescription(props.tool)}
				</span>
			</span>
			<ChevronRightIcon size={16} class="app-choice__arrow" />
		</li>
	);
}

function ChooseAppBody(props: { request: Of<"choose-app"> }) {
	const apps = props.request.apps;
	// Apps of the website open in this page; installed ones are programs of their own.
	const several = props.request.several === true;
	const installed = apps.some((app) => "installed" in app);
	const stays = installed
		? `${several ? "They open" : "It opens"} in that app's own window.`
		: `The ${several ? "files stay" : "file stays"} in this browser.`;
	return (
		<Frame
			request={props.request}
			title="Open with"
			description={`Choose an app to open ${props.request.file}. ${stays}`}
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

/** Signing in over the current page. */
function SignInBody(props: { request: Of<"sign-in"> }) {
	return (
		<div class="modal__panel modal__panel--auth">
			<CloseButton request={props.request} />
			<SignIn
				view={props.request.view}
				titleId="modal-title"
				leadId="modal-message"
				onSignedIn={() => modalState.close(true, props.request)}
			/>
		</div>
	);
}

/**
 * A desktop window's sign-in, while the system browser has it. The two buttons stay as they are
 * through every step, so keyboard focus stays too: the first only looks disabled while the
 * session is fetched.
 */
function WindowSignInBody(props: { request: Of<"window-sign-in"> }) {
	const status = windowSignIn.status;
	const failed = () => {
		const now = status();
		return now.step === "failed" ? now.message : null;
	};
	const finishing = () => status().step === "finishing";
	return (
		<Frame
			request={props.request}
			title="Finish signing in in your browser"
			description="Your browser has opened Openware to sign you in. Come back to this window when you are done there."
			actions={
				<>
					<CancelButton request={props.request} />
					<button
						type="button"
						class="button button--primary modal__confirm"
						data-autofocus=""
						aria-disabled={finishing()}
						aria-describedby={failed() === null ? undefined : "window-sign-in-error"}
						onClick={() => windowSignIn.again()}
					>
						{failed() === null ? "Open browser again" : "Try again"}
					</button>
				</>
			}
		>
			<FormError id="window-sign-in-error" message={failed()} />
			<div role="status">
				<Show when={failed() === null}>
					<p class="loading">
						<span class="spinner" aria-hidden="true" />
						{finishing() ? "Signing in..." : "Waiting for your browser..."}
					</p>
				</Show>
			</div>
		</Frame>
	);
}

/** A desktop window's About dialog: the app's version, its update channel and its updates. */
function WindowAboutBody(props: { request: Of<"window-about"> }) {
	const close = () => modalState.cancel(props.request);
	return (
		<Show when={program.state()}>
			{(state) => (
				<Frame
					request={props.request}
					title={inOpenwareApp() ? "Preferences" : `About ${state().name}`}
					description={`${inOpenwareApp() ? "Openware, version" : "Version"} ${state().version}`}
					actions={<WindowAboutActions state={state()} onClose={close} />}
				>
					<WindowAbout state={state()} />
				</Frame>
			)}
		</Show>
	);
}

function Body(props: { request: ModalRequest }) {
	const request = props.request;
	if (request.kind === "sign-in") return <SignInBody request={request} />;
	if (request.kind === "window-sign-in") return <WindowSignInBody request={request} />;
	if (request.kind === "window-about") return <WindowAboutBody request={request} />;
	if (request.kind === "confirm") return <ConfirmBody request={request} />;
	if (request.kind === "choose-files") return <ChooseFilesBody request={request} />;
	if (request.kind === "choose-app") return <ChooseAppBody request={request} />;
	if (request.kind === "save-to") return <SaveToBody request={request} />;
	if (request.kind === "move-to") return <MoveToBody request={request} />;
	if (request.kind === "name") return <NameBody request={request} />;
	if (request.kind === "preview") return <PreviewBody request={request} />;
	if (request.kind === "share") return <ShareBody request={request} />;
	return <OpenFilesBody request={request} />;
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
			onClose={() => {
				// A browser may close the dialog on a second Escape even when the first was refused.
				if (modalState.current() !== undefined && dialog?.open === false) dialog.showModal();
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
