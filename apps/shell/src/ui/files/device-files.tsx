import { For, Show } from "solid-js";
import { formatBytes } from "../../format.ts";
import { releases } from "../../releases.ts";
import { downloadFile } from "../../services/files.ts";
import { typeFromName } from "../../services/handoff.ts";
import { modalState } from "../../services/modal.ts";
import { openWith } from "../../services/open-with.ts";
import { createScratch, type StoredFile } from "../../services/scratch.ts";
import { SHELL } from "../../services/source.ts";
import { createStoredFiles, type ToolFiles } from "../../stored-files.ts";
import { AppTile } from "../app-tile.tsx";
import { ArrowRightIcon, DeviceIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { LoadError } from "../load-error.tsx";
import { Loading } from "../loading.tsx";
import { attempt, FileActions, FileName, fileCount, focusAfterDelete } from "./file-parts.tsx";

const baseName = (path: string) => path.split("/").at(-1) ?? path;

async function readStored(file: StoredFile): Promise<ArrayBuffer> {
	const data = await createScratch(file.tool).read(file.path);
	if (data === null) throw new Error("It is no longer stored.");
	return data;
}

function download(file: StoredFile): void {
	const name = baseName(file.path);
	attempt(`Could not download ${name}`, async () => {
		downloadFile(name, await readStored(file), typeFromName(name));
	});
}

function openStoredWith(file: StoredFile): void {
	const name = baseName(file.path);
	void openWith({ name, source: file.tool }, async () => ({
		name,
		type: typeFromName(name),
		data: await readStored(file),
		lastModified: Date.now(),
	}));
}

function FileGroup(props: { group: ToolFiles; onDelete: (file: StoredFile, app: string) => void }) {
	const headingId = () => `files-${props.group.tool}`;
	const app = () => releases.find(props.group.tool);
	return (
		<section class="card card--flush file-group" aria-labelledby={headingId()}>
			<header class="file-group__header">
				<AppTile name={props.group.name} project={props.group.project} />
				<div class="file-group__heading">
					<h2 id={headingId()} class="file-group__title">
						{props.group.name}
					</h2>
					<p class="file-group__meta">
						{fileCount(props.group.files.length)} · {formatBytes(props.group.used)}
					</p>
				</div>
				<Show when={app()}>
					{(tool) => (
						<Link href={`/t/${tool().id}`} class="button button--small button--quiet arrow-link">
							Open {tool().name}
							<ArrowRightIcon />
						</Link>
					)}
				</Show>
			</header>
			<table class="file-table">
				<thead>
					<tr>
						<th scope="col">Name</th>
						<th scope="col" class="table__number file-table__detail">
							Size
						</th>
						<th scope="col">
							<span class="visually-hidden">Actions</span>
						</th>
					</tr>
				</thead>
				<tbody>
					<For each={props.group.files}>
						{(file) => (
							<tr>
								<td>
									<FileName name={file.path} meta={formatBytes(file.size)} />
								</td>
								<td class="table__number file-table__detail">{formatBytes(file.size)}</td>
								<td class="file-table__actions">
									<FileActions
										name={file.path}
										onOpenWith={() => openStoredWith(file)}
										onDownload={() => download(file)}
										onDelete={() => props.onDelete(file, props.group.name)}
									/>
								</td>
							</tr>
						)}
					</For>
				</tbody>
			</table>
		</section>
	);
}

function NoDeviceFiles() {
	return (
		<div class="empty-state">
			<DeviceIcon size={32} />
			<p class="empty-state__title">No app has stored any files.</p>
			<p>Working files that apps keep in this browser appear here.</p>
			<Link href="/apps" class="button button--secondary">
				Browse apps
			</Link>
		</div>
	);
}

/** Scratch files that apps keep in this browser, one card per app. */
export function DeviceFiles() {
	const { files, failed, refetch } = createStoredFiles();

	const position = (file: StoredFile) =>
		(files() ?? [])
			.flatMap((group) => group.files)
			.findIndex((stored) => stored.tool === file.tool && stored.path === file.path);

	async function remove(file: StoredFile, appName: string): Promise<void> {
		const confirmed = await modalState.open({
			kind: "confirm",
			source: SHELL,
			request: {
				title: "Delete file",
				message: `Delete ${file.path} from ${appName}? This cannot be undone.`,
				confirmLabel: "Delete",
				tone: "danger",
			},
		});
		if (!confirmed) return;
		const index = position(file);
		attempt(`Could not delete ${file.path}`, async () => {
			await createScratch(file.tool).delete(file.path);
			await refetch();
			focusAfterDelete("files-panel-device", index);
		});
	}

	return (
		<Show
			when={!failed()}
			fallback={
				<LoadError
					message="The files in this browser could not be read."
					onRetry={() => refetch()}
				/>
			}
		>
			<Show when={files()} fallback={<Loading label="Loading files..." />}>
				{(groups) => (
					<Show when={groups().length > 0} fallback={<NoDeviceFiles />}>
						<p class="files-panel__intro">
							Working files that apps keep in this browser. They never leave this device.
						</p>
						<div class="file-groups">
							<For each={groups()}>
								{(group) => (
									<FileGroup group={group} onDelete={(file, app) => void remove(file, app)} />
								)}
							</For>
						</div>
					</Show>
				)}
			</Show>
		</Show>
	);
}
