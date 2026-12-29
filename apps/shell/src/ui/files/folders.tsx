import { createSignal, For, type JSX, onMount, Show } from "solid-js";
import { account } from "../../services/account.ts";
import { createFolder, type Folder } from "../../services/cloud.ts";
import { desktopWindow, OPENS_IN_BROWSER } from "../../services/desktop-window.ts";
import { type Drive, readDrive, trail } from "../../services/drive.ts";
import { modalState } from "../../services/modal.ts";
import { signOut } from "../../services/sign-in.ts";
import { FolderIcon, PlusIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { LoadError } from "../load-error.tsx";
import { Loading } from "../loading.tsx";
import type { Of } from "../modal-parts.tsx";

export const messageOf = (error: unknown) =>
	error instanceof Error ? error.message : "Cloud storage is not available";

/** The person's drive as a dialog reads it once, and again when it is asked to. */
export function createDrive(accept: string[] = []) {
	const [drive, setDrive] = createSignal<Drive>();
	const [failure, setFailure] = createSignal<string>();
	const load = async () => {
		setFailure(undefined);
		await readDrive(accept).then(setDrive, (error: unknown) => setFailure(messageOf(error)));
	};
	onMount(() => void load());
	return { drive, failure, load };
}

/**
 * Whose cloud files these are, in a desktop window, which shows the account nowhere else: the
 * person's name, the way to the account on the website, and Sign out, which also closes the
 * dialog.
 */
export function WindowAccount(props: { request: Of<"open-files" | "save-to"> }) {
	const leave = () => {
		modalState.cancel(props.request);
		void signOut();
	};
	return (
		<Show when={desktopWindow() !== null && account.state().user}>
			{(user) => (
				<div class="cloud-account">
					<span class="cloud-account__who">Signed in as {user().displayName}</span>
					<Link href="/account" class="button button--quiet" title={OPENS_IN_BROWSER}>
						Manage account
					</Link>
					<button type="button" class="button button--quiet" onClick={leave}>
						Sign out
					</button>
				</div>
			)}
		</Show>
	);
}

/** The drive once it has loaded, and what stands in for it until then. */
export function WithDrive(props: {
	from: ReturnType<typeof createDrive>;
	loading: string;
	children: (drive: () => Drive) => JSX.Element;
}) {
	const { drive, failure, load } = props.from;
	return (
		<Show
			when={drive()}
			fallback={
				<Show when={failure()} fallback={<Loading label={props.loading} />}>
					{(reason) => <LoadError message={reason()} onRetry={load} />}
				</Show>
			}
		>
			{(loaded) => props.children(loaded)}
		</Show>
	);
}

/** The way from the top to the folder shown. Each part of it goes back there. */
export function Trail(props: {
	folders: readonly Folder[];
	at: string | null;
	go: (id: string | null) => void;
}) {
	const parts = () => [{ id: null, name: "Cloud files" }, ...trail(props.folders, props.at)];
	return (
		<nav class="folder-trail" aria-label="Folder">
			<ol>
				<For each={parts()}>
					{(part) => (
						<li>
							<Show
								when={part.id !== props.at}
								fallback={<span aria-current="true">{part.name}</span>}
							>
								<button type="button" class="folder-trail__part" onClick={() => props.go(part.id)}>
									{part.name}
								</button>
							</Show>
						</li>
					)}
				</For>
			</ol>
		</nav>
	);
}

/** One line of a dialog's list. The whole line is the button in it. */
export function Line(props: { icon: JSX.Element; children: JSX.Element; details?: JSX.Element }) {
	return (
		<li class="cloud-file">
			{props.icon}
			{props.children}
			<span class="cloud-file__details">{props.details}</span>
		</li>
	);
}

export function FolderLines(props: { folders: Folder[]; go: (id: string) => void }) {
	return (
		<For each={props.folders}>
			{(folder) => (
				<Line
					icon={
						<span class="thumb">
							<FolderIcon size={18} class="thumb__icon" />
						</span>
					}
				>
					<button type="button" class="cloud-file__open" onClick={() => props.go(folder.id)}>
						{folder.name}
					</button>
				</Line>
			)}
		</For>
	);
}

/** Makes a folder in the one shown, and goes into it. */
function NewFolder(props: {
	at: string | null;
	made: (folder: Folder) => void;
	failed: (reason: string | undefined) => void;
}) {
	const [name, setName] = createSignal<string>();
	const [busy, setBusy] = createSignal(false);
	const make = async () => {
		if (busy()) return;
		setBusy(true);
		props.failed(undefined);
		await createFolder(name() ?? "", props.at).then(
			(folder) => {
				setName(undefined);
				props.made(folder);
			},
			(error: unknown) => props.failed(messageOf(error)),
		);
		setBusy(false);
	};
	return (
		<Show
			when={name() !== undefined}
			fallback={
				<button
					type="button"
					class="button button--small button--quiet new-folder"
					onClick={() => setName("")}
				>
					<PlusIcon size={16} />
					New folder
				</button>
			}
		>
			<form
				class="new-folder new-folder--open"
				onSubmit={(event) => {
					event.preventDefault();
					void make();
				}}
			>
				<input
					ref={(input) => queueMicrotask(() => input.focus())}
					type="text"
					aria-label="Name of the new folder"
					placeholder="Name of the new folder"
					maxLength={100}
					value={name() ?? ""}
					onInput={(event) => setName(event.currentTarget.value)}
				/>
				<button
					type="submit"
					class="button button--small button--secondary"
					disabled={name()?.trim() === ""}
					aria-disabled={busy()}
				>
					Add
				</button>
			</form>
		</Show>
	);
}

export function Problem(props: { text: string | undefined }) {
	return (
		<Show when={props.text}>
			<p class="notice notice--danger" role="alert">
				{props.text}
			</p>
		</Show>
	);
}

/** The folder shown is the one chosen. */
export function FolderChoice(props: {
	folders: Folder[];
	at: string | null;
	go: (id: string | null) => void;
	made: (folder: Folder) => void;
	failed: (reason: string | undefined) => void;
}) {
	const here = () => props.folders.filter((folder) => folder.parent === props.at);
	return (
		<div class="folder-choice">
			<Trail folders={props.folders} at={props.at} go={props.go} />
			<Show when={here().length > 0}>
				<ul class="row-list cloud-files">
					<FolderLines folders={here()} go={props.go} />
				</ul>
			</Show>
			<NewFolder at={props.at} made={props.made} failed={props.failed} />
		</div>
	);
}
