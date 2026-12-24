import type { AppFile } from "@openware/tool-sdk";
import { createSignal, For, Show } from "solid-js";
import { formatCount, formatRenewal } from "../../format.ts";
import { router } from "../../router.ts";
import { account } from "../../services/account.ts";
import { conversation } from "../../services/assistant/conversation.ts";
import { programWindow } from "../../services/desktop-window.ts";
import { openSignIn } from "../../services/sign-in.ts";
import { SHELL } from "../../services/source.ts";
import { toastState } from "../../services/toasts.ts";
import { AttachIcon, CloseIcon, FileIcon, SendIcon, StopIcon } from "../icons.tsx";
import { Link } from "../link.tsx";

/** What is written but not sent, which stays when the person goes to another page. */
const [draft, setDraft] = createSignal("");
const [files, setFiles] = createSignal<AppFile[]>([]);

/** Why the assistant takes no request now, if so. */
export function whyOff(): string | undefined {
	if (account.assistantOn() === false) return "The assistant is not switched on yet";
	const credits = account.state().credits;
	if (credits === null || credits.left > 0) return undefined;
	return `You have no credits left until ${formatRenewal(credits.renewsAt)}`;
}

async function attach(chosen: FileList | null): Promise<void> {
	try {
		const read = await Promise.all(
			[...(chosen ?? [])].map(async (file) => ({
				name: file.name,
				bytes: new Uint8Array(await file.arrayBuffer()),
			})),
		);
		const names = new Set(read.map((file) => file.name));
		setFiles((held) => [...held.filter((file) => !names.has(file.name)), ...read]);
	} catch {
		toastState.show(SHELL, "Could not read the file. Try again", "error");
	}
}

function Attached() {
	return (
		<Show when={files().length > 0}>
			<ul class="composer__files" aria-label="Attached files">
				<For each={files()}>
					{(file) => (
						<li class="assistant-file">
							<FileIcon size={14} />
							{file.name}
							<button
								type="button"
								class="composer__remove"
								aria-label={`Remove ${file.name}`}
								onClick={() => setFiles((held) => held.filter((other) => other !== file))}
							>
								<CloseIcon size={12} />
							</button>
						</li>
					)}
				</For>
			</ul>
		</Show>
	);
}

/**
 * Sends a request to the assistant. Signed out, it asks the person to sign in first and sends once
 * they have.
 */
export async function sendRequest(request: string, attached: AppFile[] = []): Promise<boolean> {
	const signedIn = account.state().status === "signed-in" || (await openSignIn());
	if (!signedIn || conversation.working()) return false;
	// Home starts afresh once the last conversation has gone on beside a document.
	const beside = programWindow() !== null || router.route().name === "workspace";
	if (!beside && conversation.moved()) conversation.clear();
	conversation.send(request, attached);
	return true;
}

function Actions(props: { off: boolean; ready: boolean }) {
	let chooser: HTMLInputElement | undefined;
	return (
		<div class="composer__actions">
			<input
				ref={chooser}
				type="file"
				multiple
				hidden
				onChange={(event) => {
					void attach(event.currentTarget.files);
					event.currentTarget.value = "";
				}}
			/>
			<button
				type="button"
				class="button button--quiet button--icon"
				aria-label="Attach files"
				title="Attach files"
				disabled={props.off}
				onClick={() => chooser?.click()}
			>
				<AttachIcon />
			</button>
			<Show
				when={conversation.working()}
				fallback={
					<button
						type="submit"
						class="button button--primary button--icon composer__send"
						aria-label="Send"
						title="Send"
						disabled={!props.ready}
					>
						<SendIcon />
					</button>
				}
			>
				<button
					type="button"
					class="button button--secondary button--icon composer__send"
					aria-label="Stop"
					title="Stop"
					onClick={() => conversation.stop()}
				>
					<StopIcon />
				</button>
			</Show>
		</div>
	);
}

/** The field a request to the assistant is written in. Enter sends; Shift and Enter starts a line. */
export function Composer(props: { placeholder: string; autofocus?: boolean }) {
	let field: HTMLTextAreaElement | undefined;
	const off = () => whyOff() !== undefined;
	const ready = () => draft().trim() !== "" && !off() && !conversation.working();

	async function send(): Promise<void> {
		if (!ready()) return;
		const [request, attached] = [draft().trim(), files()];
		if (!(await sendRequest(request, attached))) return;
		setDraft("");
		setFiles([]);
		field?.focus();
	}

	return (
		<form
			class="composer"
			aria-label="Ask the assistant"
			onSubmit={(event) => {
				event.preventDefault();
				void send();
			}}
			onDragOver={(event) => event.preventDefault()}
			onDrop={(event) => {
				event.preventDefault();
				void attach(event.dataTransfer?.files ?? null);
			}}
		>
			<Attached />
			<textarea
				ref={field}
				class="composer__field"
				aria-label="Message to the assistant"
				rows="1"
				placeholder={whyOff() ?? props.placeholder}
				disabled={off()}
				autofocus={props.autofocus}
				value={draft()}
				onInput={(event) => setDraft(event.currentTarget.value)}
				onKeyDown={(event) => {
					if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
					event.preventDefault();
					void send();
				}}
			/>
			<Actions off={off()} ready={ready()} />
		</form>
	);
}

/** Said beside the field: the credits left, and where what the assistant reads goes. */
export function AssistantNotice() {
	return (
		<p class="composer-notice">
			<Show when={account.state().credits}>
				{(credits) => (
					<Link href="/account" class="composer-credits">
						{formatCount(credits().left)} of {formatCount(credits().limit)} credits left
					</Link>
				)}
			</Show>
			What you write, and what the assistant reads in your documents, is sent to an AI provider. It
			can make mistakes.
		</p>
	);
}
