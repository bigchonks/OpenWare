import type { CloudFile } from "@openware/tool-sdk";
import { createSignal, For, Match, Show, Switch } from "solid-js";
import { formatBytes, formatDay } from "../../format.ts";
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
import { openSignIn } from "../../services/sign-in.ts";
import { SHELL } from "../../services/source.ts";
import { CloudIcon } from "../icons.tsx";
import { LoadError } from "../load-error.tsx";
import { Loading } from "../loading.tsx";
import { StorageMeter } from "../storage-meter.tsx";
import { attempt, FileActions, FileName, fileCount, focusAfterDelete } from "./file-parts.tsx";

type CloudList =
	| { status: "loading" }
	| { status: "ready"; files: CloudFile[] }
	| { status: "error"; message: string };

const modified = (file: CloudFile) => formatDay(file.modifiedAt);

function createCloudList() {
	const [list, setList] = createSignal<CloudList>({ status: "loading" });
	async function load(): Promise<void> {
		try {
			const files = await listCloudFiles();
			setList({ status: "ready", files: [...files].sort((a, b) => b.modifiedAt - a.modifiedAt) });
		} catch (error) {
			setList({
				status: "error",
				message: error instanceof Error ? error.message : "Cloud storage is not available",
			});
			// A session that ended shows the sign-in prompt instead.
			void account.refresh();
		}
	}
	void load();
	return { list, load };
}

async function fetchFile(file: CloudFile) {
	const opened = await openCloudFile(file.id);
	return {
		name: opened.name === "" ? file.name : opened.name,
		type: opened.type,
		data: opened.data,
		lastModified: opened.modifiedAt,
	};
}

function CloudRow(props: { file: CloudFile; onDelete: () => void }) {
	const file = props.file;
	return (
		<tr>
			<td>
				<FileName name={file.name} meta={`${formatBytes(file.size)} · ${modified(file)}`} />
			</td>
			<td class="table__number file-table__detail">{formatBytes(file.size)}</td>
			<td class="file-table__detail file-table__date">{modified(file)}</td>
			<td class="file-table__actions">
				<FileActions
					name={file.name}
					onOpenWith={() => void openWith({ name: file.name }, () => fetchFile(file))}
					onDownload={() =>
						attempt(`Could not download ${file.name}`, async () => {
							const stored = await downloadCloudFile(file.id);
							downloadFile(stored.name === "" ? file.name : stored.name, stored.data, stored.type);
						})
					}
					onDelete={() => props.onDelete()}
				/>
			</td>
		</tr>
	);
}

function CloudTable(props: { files: CloudFile[]; onDelete: (file: CloudFile) => void }) {
	return (
		<table class="file-table">
			<thead>
				<tr>
					<th scope="col">Name</th>
					<th scope="col" class="table__number file-table__detail">
						Size
					</th>
					<th scope="col" class="file-table__detail">
						Modified
					</th>
					<th scope="col">
						<span class="visually-hidden">Actions</span>
					</th>
				</tr>
			</thead>
			<tbody>
				<For each={props.files}>
					{(file) => <CloudRow file={file} onDelete={() => props.onDelete(file)} />}
				</For>
			</tbody>
		</table>
	);
}

function NoCloudFiles() {
	return (
		<div class="empty-state files-cloud__empty">
			<CloudIcon size={32} />
			<p class="empty-state__title">No files in your cloud yet.</p>
			<p>Apps that use cloud storage save files here, so you can open them on any device.</p>
		</div>
	);
}

function CloudFiles() {
	const { list, load } = createCloudList();
	const ready = () => {
		const current = list();
		return current.status === "ready" ? current.files : undefined;
	};
	const failure = () => {
		const current = list();
		return current.status === "error" ? current.message : undefined;
	};

	async function remove(file: CloudFile): Promise<void> {
		const confirmed = await modalState.open({
			kind: "confirm",
			source: SHELL,
			request: {
				title: "Delete file",
				message: `Delete ${file.name} from your cloud storage? This cannot be undone.`,
				confirmLabel: "Delete",
				tone: "danger",
			},
		});
		if (!confirmed) return;
		const index = ready()?.findIndex((listed) => listed.id === file.id) ?? -1;
		attempt(`Could not delete ${file.name}`, async () => {
			await deleteCloudFile(file.id);
			await Promise.all([load(), account.refresh()]);
			focusAfterDelete("files-panel-cloud", index);
		});
	}

	return (
		<div class="card card--flush files-cloud">
			<Show when={account.state().storage !== null || ready() !== undefined}>
				<header class="files-cloud__header">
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
					<Show when={ready()}>
						{(files) => <p class="files-cloud__count">{fileCount(files().length)}</p>}
					</Show>
				</header>
			</Show>
			<Switch fallback={<Loading label="Loading cloud files..." />}>
				<Match when={failure()}>
					{(message) => (
						<LoadError message={`Cloud files could not be loaded. ${message()}`} onRetry={load} />
					)}
				</Match>
				<Match when={ready()?.length === 0}>
					<NoCloudFiles />
				</Match>
				<Match when={ready()}>
					{(files) => <CloudTable files={files()} onDelete={(file) => void remove(file)} />}
				</Match>
			</Switch>
		</div>
	);
}

function CloudSignIn(props: { unavailable: boolean }) {
	return (
		<div class="card cloud-prompt">
			<span class="cloud-prompt__icon">
				<CloudIcon size={28} />
			</span>
			<h2 class="cloud-prompt__title">Sign in to see your cloud files</h2>
			<p class="cloud-prompt__text">
				A free account keeps 1 GB of files in the cloud, so you can open them on any device.
			</p>
			<Show when={props.unavailable}>
				<p class="notice notice--warning">Accounts are not available right now. Try again later.</p>
			</Show>
			<div class="cluster cloud-prompt__actions">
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
		</div>
	);
}

/** The Cloud tab: the signed-in user's cloud files, or a prompt to sign in. */
export function CloudPanel() {
	const status = () => account.state().status;
	return (
		<Switch fallback={<CloudSignIn unavailable={status() === "unavailable"} />}>
			<Match when={status() === "loading"}>
				<Loading label="Loading cloud files..." />
			</Match>
			<Match when={status() === "signed-in"}>
				<CloudFiles />
			</Match>
		</Switch>
	);
}
