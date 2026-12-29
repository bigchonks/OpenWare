import { createSignal, For, Show } from "solid-js";
import { formatBytes, formatEdited } from "../../format.ts";
import { router } from "../../router.ts";
import type { Folder, StoredFile } from "../../services/cloud.ts";
import { type Drive, inside, placeName, within } from "../../services/drive.ts";
import { modalState } from "../../services/modal.ts";
import {
	DownloadIcon,
	EditIcon,
	FileIcon,
	FolderIcon,
	HandoffIcon,
	PlusIcon,
	TrashIcon,
	UploadIcon,
} from "../icons.tsx";
import { Link } from "../link.tsx";
import * as act from "./cloud-actions.ts";
import { fileCount } from "./file-parts.tsx";
import { Trail } from "./folders.tsx";
import { RowMenu } from "./row-menu.tsx";
import { isPicture, Thumb } from "./thumb.tsx";

export const CLOUD_PANEL = "cloud-files-list";
export const folderHref = (id: string | null) => (id === null ? "/files" : `/files?folder=${id}`);

/** "PDF file", from the end of the file's name. */
export function fileKind(name: string): string {
	const extension = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1];
	return extension === undefined ? "File" : `${extension.toUpperCase()} file`;
}

function FolderRow(props: { folder: Folder; page: act.Page }) {
	const { folder, page } = props;
	const held = () => fileCount(within(page.drive(), folder.id).files.length);
	return (
		<tr>
			<td>
				<Link href={folderHref(folder.id)} class="file-name file-name--link">
					<span class="thumb">
						<FolderIcon size={20} class="thumb__icon" />
					</span>
					<span class="file-name__text">
						<span class="file-name__label">{folder.name}</span>
						<span class="file-name__meta">{held()}</span>
					</span>
				</Link>
			</td>
			<td class="file-table__detail file-table__date">Folder</td>
			<td class="file-table__detail file-table__date">{held()}</td>
			<td class="table__number file-table__detail" />
			<td class="file-table__actions">
				<div class="file-actions">
					<RowMenu
						name={folder.name}
						actions={[
							{
								label: "Rename",
								icon: <EditIcon size={18} />,
								run: () => void act.renameFolder(page, folder),
							},
							{
								label: "Move",
								icon: <FolderIcon size={18} />,
								run: () => void act.moveFolder(page, folder),
							},
							{
								label: "Delete",
								icon: <TrashIcon size={18} />,
								danger: true,
								run: () => void act.removeFolder(page, folder),
							},
						]}
					/>
				</div>
			</td>
		</tr>
	);
}

function FileLabel(props: { file: StoredFile; meta: string }) {
	return (
		<>
			<Thumb file={props.file} />
			<span class="file-name__text">
				<span class="file-name__label">{props.file.name}</span>
				<span class="file-name__meta">{props.meta}</span>
			</span>
		</>
	);
}

function FileRow(props: { file: StoredFile; page: act.Page; place: string }) {
	const { file, page } = props;
	const edited = formatEdited(file.modifiedAt);
	const where = () => (props.place === "" ? "" : `${props.place} · `);
	const meta = () => `${where()}${formatBytes(file.size)} · ${edited}`;
	return (
		<tr>
			<td>
				<Show
					when={isPicture(file)}
					fallback={
						<span class="file-name">
							<FileLabel file={file} meta={meta()} />
						</span>
					}
				>
					<button
						type="button"
						class="file-name file-name--link file-name--button"
						title="Look at it"
						onClick={() => void modalState.open({ kind: "preview", file })}
					>
						<FileLabel file={file} meta={meta()} />
					</button>
				</Show>
			</td>
			<td class="file-table__detail file-table__date">
				{props.place === "" ? fileKind(file.name) : props.place}
			</td>
			<td class="file-table__detail file-table__date">{edited}</td>
			<td class="table__number file-table__detail">{formatBytes(file.size)}</td>
			<td class="file-table__actions">
				<div class="file-actions">
					<button
						type="button"
						class="button button--small button--secondary"
						onClick={() => act.openFileWith(file)}
					>
						<HandoffIcon />
						<span class="file-actions__label">Open with</span>
						<span class="visually-hidden"> {file.name}</span>
					</button>
					<RowMenu
						name={file.name}
						actions={[
							{
								label: "Download",
								icon: <DownloadIcon size={18} />,
								run: () => act.download(file),
							},
							{
								label: "Rename",
								icon: <EditIcon size={18} />,
								run: () => void act.renameFile(page, file),
							},
							{
								label: "Move",
								icon: <FolderIcon size={18} />,
								run: () => void act.moveFile(page, file),
							},
							{
								label: "Delete",
								icon: <TrashIcon size={18} />,
								danger: true,
								run: () => void act.removeFile(page, file),
							},
						]}
					/>
				</div>
			</td>
		</tr>
	);
}

/** Makes folders and uploads files, from a picker or dropped on the section. */
function Tools(props: { at: string | null; page: act.Page; onFiles: (files: File[]) => void }) {
	let input: HTMLInputElement | undefined;
	return (
		<div class="files-section__tools">
			<button
				type="button"
				class="button button--secondary"
				onClick={() => void act.addFolder(props.page, props.at)}
			>
				<PlusIcon size={18} />
				New folder
			</button>
			<button type="button" class="button button--primary" onClick={() => input?.click()}>
				<UploadIcon size={18} />
				Upload
			</button>
			<input
				ref={input}
				type="file"
				multiple
				hidden
				aria-label="Files to upload"
				onChange={(event) => {
					props.onFiles([...(event.currentTarget.files ?? [])]);
					event.currentTarget.value = "";
				}}
			/>
		</div>
	);
}

const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") === true;

/**
 * The account's cloud files. It shows one folder, or, while `found` holds what a search found, those
 * files from every folder with the place each is in.
 */
export function CloudFiles(props: { at: string | null; found: Drive | undefined; page: act.Page }) {
	const [uploading, setUploading] = createSignal<string>();
	const [over, setOver] = createSignal(false);
	const shown = () => props.found ?? inside(props.page.drive(), props.at);
	const count = () => shown().files.length + shown().folders.length;
	const send = (files: File[]) => {
		if (files.length > 0 && uploading() === undefined)
			void act.upload(props.page, files, props.at, setUploading);
	};
	return (
		<section
			class="files-section files-section--drop"
			aria-labelledby="cloud-files-heading"
			data-over={over() ? "" : undefined}
			onDragOver={(event) => {
				if (!carriesFiles(event)) return;
				event.preventDefault();
				setOver(true);
			}}
			onDragLeave={(event) => {
				const to = event.relatedTarget;
				if (!(to instanceof Node && event.currentTarget.contains(to))) setOver(false);
			}}
			onDrop={(event) => {
				if (!carriesFiles(event)) return;
				event.preventDefault();
				setOver(false);
				send([...(event.dataTransfer?.files ?? [])]);
			}}
		>
			<header class="files-section__head">
				<div>
					<h2 id="cloud-files-heading">Cloud files</h2>
					<p>Files any app can open. Each can be up to 100 MB.</p>
				</div>
				<Tools at={props.at} page={props.page} onFiles={send} />
			</header>
			<Show when={props.at !== null && props.found === undefined}>
				<Trail
					folders={props.page.drive().folders}
					at={props.at}
					go={(id) => router.navigate(folderHref(id))}
				/>
			</Show>
			<p class="files-section__status" role="status">
				<Show when={uploading()}>
					<span class="spinner" aria-hidden="true" />
					{uploading()}
				</Show>
			</p>
			<div id={CLOUD_PANEL} class="files-list" tabindex="-1">
				<Show when={count() > 0} fallback={<Empty searching={props.found !== undefined} />}>
					<table class="file-table">
						<thead>
							<tr>
								<th scope="col">Name</th>
								<th scope="col" class="file-table__detail">
									{props.found === undefined ? "Kind" : "Folder"}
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
							<For each={shown().folders}>
								{(folder) => <FolderRow folder={folder} page={props.page} />}
							</For>
							<For each={shown().files}>
								{(file) => (
									<FileRow
										file={file}
										page={props.page}
										place={
											props.found === undefined
												? ""
												: placeName(props.page.drive().folders, file.folder) || "Cloud files"
										}
									/>
								)}
							</For>
						</tbody>
					</table>
				</Show>
			</div>
		</section>
	);
}

function Empty(props: { searching: boolean }) {
	return (
		<div class="empty-state">
			<FileIcon size={32} />
			<p class="empty-state__title">{props.searching ? "No files match" : "Nothing here yet"}</p>
			<p>
				{props.searching
					? "Try another word from the file's name."
					: "Drop files here, or save to the cloud from any app."}
			</p>
		</div>
	);
}
