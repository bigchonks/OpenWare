import type { CloudFile } from "@openware/tool-sdk";
import { createEffect, createMemo, createSignal, For, on, onMount, Show } from "solid-js";
import { formatBytes, formatEdited } from "../../format.ts";
import { releases, type ShellTool } from "../../releases.ts";
import { account } from "../../services/account.ts";
import {
	deleteCloudFile,
	downloadCloudFile,
	listCloudFiles,
	openCloudFile,
} from "../../services/cloud.ts";
import { downloadFile } from "../../services/files.ts";
import { modalState } from "../../services/modal.ts";
import { openWith } from "../../services/open-with.ts";
import { sessionHref, sessions } from "../../services/sessions.ts";
import { openSignIn } from "../../services/sign-in.ts";
import { SHELL } from "../../services/source.ts";
import { AppTile } from "../app-tile.tsx";
import { attempt, FileActions, FileName, focusAfterDelete } from "../files/file-parts.tsx";
import { FileIcon, SearchIcon, TrashIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { LoadError } from "../load-error.tsx";
import { Loading } from "../loading.tsx";
import { StorageMeter } from "../storage-meter.tsx";

const PANEL = "files-list";

/** One line of the list: a document an app keeps, or a file. */
type Entry =
	| {
			kind: "document";
			id: string;
			name: string;
			tool: ShellTool;
			/** Kept in the account; otherwise it lasts as long as this tab. */
			saved: boolean;
			modifiedAt: number;
			size: number | undefined;
	  }
	| { kind: "file"; id: string; name: string; file: CloudFile; modifiedAt: number; size: number };

const signedIn = () => account.state().status === "signed-in";

function documents(): Entry[] {
	const saved = sessions.saved();
	const unsaved = sessions.open().filter((session) => !saved.some(({ id }) => id === session.id));
	return [
		...unsaved.map((session) => ({
			kind: "document" as const,
			id: session.id,
			name: session.title(),
			tool: session.tool,
			saved: false,
			modifiedAt: Number.POSITIVE_INFINITY,
			size: undefined,
		})),
		...saved.flatMap((session) => {
			const tool = releases.find(session.tool);
			if (tool === undefined) return [];
			const { id, title: name, modifiedAt, size } = session;
			return [{ kind: "document" as const, id, name, tool, saved: true, modifiedAt, size }];
		}),
	];
}

/** "PDF file", from the end of the file's name. */
function fileKind(name: string): string {
	const extension = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1];
	return extension === undefined ? "File" : `${extension.toUpperCase()} file`;
}

const kindOf = (entry: Entry) => (entry.kind === "file" ? fileKind(entry.name) : entry.tool.name);
const changed = (entry: Entry) =>
	entry.kind === "document" && !entry.saved ? "Open, not saved" : formatEdited(entry.modifiedAt);

async function confirmDelete(name: string, message: string): Promise<boolean> {
	return modalState.open({
		kind: "confirm",
		source: SHELL,
		request: { title: `Delete ${name}?`, message, confirmLabel: "Delete", tone: "danger" },
	});
}

function DocumentRow(props: { entry: Extract<Entry, { kind: "document" }>; onDelete: () => void }) {
	const { tool } = props.entry;
	return (
		<>
			<td>
				<Link href={sessionHref({ id: props.entry.id, tool })} class="file-name file-name--link">
					<AppTile name={tool.name} project={tool.project} size="small" />
					<span class="file-name__text">
						<span class="file-name__label">{props.entry.name}</span>
						<span class="file-name__meta">{`${tool.name} · ${changed(props.entry)}`}</span>
					</span>
				</Link>
			</td>
			<td class="file-table__detail file-table__date">{tool.name}</td>
			<td class="file-table__detail file-table__date">{changed(props.entry)}</td>
			<td class="table__number file-table__detail">
				{props.entry.size === undefined ? "" : formatBytes(props.entry.size)}
			</td>
			<td class="file-table__actions">
				<Show when={props.entry.saved}>
					<div class="file-actions">
						<button
							type="button"
							class="button button--small button--quiet file-actions__delete"
							title="Delete"
							onClick={() => props.onDelete()}
						>
							<TrashIcon />
							<span class="file-actions__label">Delete</span>
							<span class="visually-hidden"> {props.entry.name}</span>
						</button>
					</div>
				</Show>
			</td>
		</>
	);
}

const fetchFile = async (file: CloudFile) => {
	const { name, type, data, modifiedAt } = await openCloudFile(file.id);
	return { name: name === "" ? file.name : name, type, data, lastModified: modifiedAt };
};

function download(file: CloudFile): void {
	attempt(`Could not download ${file.name}`, async () => {
		const stored = await downloadCloudFile(file.id);
		downloadFile(stored.name === "" ? file.name : stored.name, stored.data, stored.type);
	});
}

function FileRow(props: { entry: Extract<Entry, { kind: "file" }>; onDelete: () => void }) {
	const { file } = props.entry;
	const kind = fileKind(file.name);
	return (
		<>
			<td>
				<FileName name={file.name} meta={`${kind} · ${changed(props.entry)}`} />
			</td>
			<td class="file-table__detail file-table__date">{kind}</td>
			<td class="file-table__detail file-table__date">{changed(props.entry)}</td>
			<td class="table__number file-table__detail">{formatBytes(file.size)}</td>
			<td class="file-table__actions">
				<FileActions
					name={file.name}
					onOpenWith={() => void openWith({ name: file.name }, () => fetchFile(file))}
					onDownload={() => download(file)}
					onDelete={() => props.onDelete()}
				/>
			</td>
		</>
	);
}

function Table(props: { entries: Entry[]; onDelete: (entry: Entry) => void }) {
	return (
		<table class="file-table">
			<thead>
				<tr>
					<th scope="col">Name</th>
					<th scope="col" class="file-table__detail">
						Kind
					</th>
					<th scope="col" class="file-table__detail">
						Changed
					</th>
					<th scope="col" class="table__number file-table__detail">
						Size
					</th>
					<th scope="col">
						<span class="visually-hidden">Actions</span>
					</th>
				</tr>
			</thead>
			<tbody>
				<For each={props.entries}>
					{(entry) => (
						<tr>
							{entry.kind === "file" ? (
								<FileRow entry={entry} onDelete={() => props.onDelete(entry)} />
							) : (
								<DocumentRow entry={entry} onDelete={() => props.onDelete(entry)} />
							)}
						</tr>
					)}
				</For>
			</tbody>
		</table>
	);
}

function SignInLine() {
	const unavailable = () => account.state().status === "unavailable";
	return (
		<Show when={!signedIn() && account.state().status !== "loading"}>
			<div class="files-sign-in">
				<p>
					{unavailable()
						? "Accounts are not available right now, so your saved files cannot be shown."
						: "Sign in to see the files in your account and keep what you make. A free account holds 1 GB."}
				</p>
				<button type="button" class="button button--primary" onClick={() => void openSignIn()}>
					Sign in
				</button>
				<button
					type="button"
					class="button button--secondary"
					onClick={() => void openSignIn("sign-up")}
				>
					Create free account
				</button>
			</div>
		</Show>
	);
}

function Nothing(props: { searching: boolean }) {
	return (
		<div class="empty-state">
			<FileIcon size={32} />
			<p class="empty-state__title">{props.searching ? "No files match" : "No files yet"}</p>
			<p>
				{props.searching
					? "Try another word from the file's name."
					: "What you make in the apps appears here, newest first."}
			</p>
			<Show when={!props.searching}>
				<Link href="/" class="button button--secondary">
					Make something
				</Link>
			</Show>
		</div>
	);
}

/** The account's cloud files, read again after each sign-in and change. */
function createCloudFiles() {
	const [files, setFiles] = createSignal<CloudFile[] | undefined>();
	const [failure, setFailure] = createSignal<string | undefined>();
	async function load(): Promise<void> {
		setFailure(undefined);
		if (!signedIn()) {
			setFiles([]);
			return;
		}
		try {
			setFiles(await listCloudFiles());
		} catch (error) {
			setFailure(error instanceof Error ? error.message : "Cloud storage is not available");
			// A session that ended shows the way to sign in instead.
			void account.refresh();
		}
	}
	createEffect(on(account.who, ({ status }) => status !== "loading" && void load()));
	return { files, failure, load };
}

/** The Files page at /files: every document and file of the person in one list, newest first. */
export function FilesPage() {
	const { files, failure, load } = createCloudFiles();
	const [query, setQuery] = createSignal("");
	onMount(() => void sessions.refresh());
	const all = createMemo<Entry[]>(() =>
		[
			...documents(),
			...(files() ?? []).map((file) => ({
				kind: "file" as const,
				id: file.id,
				name: file.name,
				file,
				modifiedAt: file.modifiedAt,
				size: file.size,
			})),
		].sort((a, b) => (a.modifiedAt === b.modifiedAt ? 0 : b.modifiedAt - a.modifiedAt)),
	);
	const shown = createMemo(() => {
		const words = query().toLowerCase().split(/\s+/).filter(Boolean);
		return all().filter((entry) => {
			const text = `${entry.name} ${kindOf(entry)}`.toLowerCase();
			return words.every((word) => text.includes(word));
		});
	});

	async function remove(entry: Entry): Promise<void> {
		const message =
			entry.kind === "file"
				? "The file is removed from your cloud storage. This cannot be undone."
				: "The document is removed from your account. This cannot be undone.";
		if (!(await confirmDelete(entry.name, message))) return;
		// By its id: the list may have loaded again while the question was open.
		const index = shown()
			.filter((other) => other.kind === "file" || other.saved)
			.findIndex((other) => other.id === entry.id);
		attempt(`Could not delete ${entry.name}`, async () => {
			await (entry.kind === "file" ? deleteCloudFile(entry.id) : sessions.remove(entry.id));
			await Promise.all([load(), account.refresh()]);
			focusAfterDelete(PANEL, index);
		});
	}

	return (
		<section class="page files-page" aria-labelledby="files-heading">
			<header class="files-page__head">
				<h1 id="files-heading">Files</h1>
				<Show when={account.state().storage}>
					{(storage) => (
						<StorageMeter
							compact
							used={storage().used}
							limit={storage().limit}
							label="Cloud storage used"
						/>
					)}
				</Show>
			</header>
			<SignInLine />
			<Show when={all().length > 0}>
				<span class="input-icon files-search">
					<SearchIcon />
					<input
						type="search"
						aria-label="Search files"
						placeholder="Search files"
						autocomplete="off"
						value={query()}
						onInput={(event) => setQuery(event.currentTarget.value)}
					/>
				</span>
			</Show>
			<Show when={failure()}>
				{(message) => (
					<LoadError message={`Cloud files could not be loaded. ${message()}`} onRetry={load} />
				)}
			</Show>
			<div id={PANEL} class="files-list" tabindex="-1">
				<Show
					when={files() !== undefined || failure() !== undefined}
					fallback={<Loading label="Loading files..." />}
				>
					<Show when={shown().length > 0} fallback={<Nothing searching={all().length > 0} />}>
						<Table entries={shown()} onDelete={(entry) => void remove(entry)} />
					</Show>
				</Show>
			</div>
		</section>
	);
}
