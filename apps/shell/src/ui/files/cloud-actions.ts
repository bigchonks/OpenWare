import {
	changeCloudFile,
	changeFolder,
	createFolder,
	deleteCloudFile,
	deleteFolder,
	downloadCloudFile,
	type Folder,
	openCloudFile,
	type StoredFile,
	saveCloudFile,
	tooLarge,
} from "../../services/cloud.ts";
import { type Drive, freeName, inside, within } from "../../services/drive.ts";
import { downloadFile } from "../../services/files.ts";
import { typeFromName } from "../../services/handoff.ts";
import { modalState } from "../../services/modal.ts";
import { openWith } from "../../services/open-with.ts";
import { SHELL } from "../../services/source.ts";
import { toastState } from "../../services/toasts.ts";
import { attempt, fileCount } from "./file-parts.tsx";

/** What the actions need of the page: the drive as it is now, and to read it again. */
export interface Page {
	drive: () => Drive;
	/** Does the work, then reads the drive and the storage in use again. */
	change: (work?: () => Promise<unknown>) => Promise<void>;
}

const askName = (title: string, label: string, value: string, confirmLabel: string) =>
	modalState.open({ kind: "name", title, label, value, confirmLabel });

const askDelete = (name: string, message: string) =>
	modalState.open({
		kind: "confirm",
		source: SHELL,
		request: { title: `Delete ${name}?`, message, confirmLabel: "Delete", tone: "danger" },
	});

export function download(file: StoredFile): void {
	attempt(`Could not download ${file.name}`, async () => {
		const stored = await downloadCloudFile(file.id);
		downloadFile(file.name, stored.data, stored.type);
	});
}

export function openFileWith(file: StoredFile): void {
	void openWith({ name: file.name }, async () => {
		const { type, data, modifiedAt } = await openCloudFile(file.id);
		return { name: file.name, type, data, lastModified: modifiedAt };
	});
}

export async function renameFile(page: Page, file: StoredFile): Promise<void> {
	const name = await askName("Rename file", "New name", file.name, "Rename");
	if (name === null) return;
	attempt(`Could not rename ${file.name}`, () =>
		page.change(() => changeCloudFile(file.id, { name })),
	);
}

export async function moveFile(page: Page, file: StoredFile): Promise<void> {
	const { folders } = page.drive();
	const request = { kind: "move-to" as const, name: file.name, folders, from: file.folder };
	const target = await modalState.open(request);
	// A folder may have been made in the dialog, also when nothing was moved.
	if (target === null) return page.change();
	attempt(`Could not move ${file.name}`, () =>
		page.change(() => changeCloudFile(file.id, { folder: target.folder })),
	);
}

export async function removeFile(page: Page, file: StoredFile): Promise<void> {
	const message = "The file is removed from your cloud storage. This cannot be undone.";
	if (!(await askDelete(file.name, message))) return;
	attempt(`Could not delete ${file.name}`, () => page.change(() => deleteCloudFile(file.id)));
}

export async function addFolder(page: Page, parent: string | null): Promise<void> {
	const name = await askName("New folder", "Name", "", "Create");
	if (name === null) return;
	attempt(`Could not make ${name}`, () => page.change(() => createFolder(name, parent)));
}

export async function renameFolder(page: Page, folder: Folder): Promise<void> {
	const name = await askName("Rename folder", "New name", folder.name, "Rename");
	if (name === null) return;
	attempt(`Could not rename ${folder.name}`, () =>
		page.change(() => changeFolder(folder.id, { name })),
	);
}

export async function moveFolder(page: Page, folder: Folder): Promise<void> {
	const { folders } = page.drive();
	const { name, parent: from, id: moving } = folder;
	const target = await modalState.open({ kind: "move-to", name, folders, from, moving });
	if (target === null) return page.change();
	attempt(`Could not move ${name}`, () =>
		page.change(() => changeFolder(moving, { parent: target.folder })),
	);
}

export async function removeFolder(page: Page, folder: Folder): Promise<void> {
	const { files } = within(page.drive(), folder.id);
	const message =
		files.length === 0
			? "The folder is empty."
			: `The ${fileCount(files.length)} in it ${files.length === 1 ? "is" : "are"} deleted too. This cannot be undone.`;
	if (!(await askDelete(folder.name, message))) return;
	attempt(`Could not delete ${folder.name}`, () => page.change(() => deleteFolder(folder.id)));
}

/**
 * Uploads files into a folder one after the other, telling `progress` which one is on its way. One
 * that fails says why and the others go on. A name that is taken gets a number.
 */
export async function upload(
	page: Page,
	files: readonly File[],
	folder: string | null,
	progress: (text: string | undefined) => void,
): Promise<void> {
	const taken: { name: string }[] = [...inside(page.drive(), folder).files];
	let done = 0;
	for (const [index, file] of files.entries()) {
		const refused = tooLarge(file.size);
		if (refused !== undefined) {
			toastState.show(SHELL, `Could not upload ${file.name}. ${refused}`, "error");
			continue;
		}
		const several = files.length > 1 ? ` (${index + 1} of ${files.length})` : "";
		progress(`Uploading ${file.name}${several}...`);
		const name = freeName(file.name, taken);
		const type = file.type === "" ? typeFromName(file.name) : file.type;
		try {
			await page.change(() => saveCloudFile({ name, data: file, type }, folder));
			taken.push({ name });
			done += 1;
		} catch (error) {
			const reason = error instanceof Error ? ` ${error.message}` : "";
			toastState.show(SHELL, `Could not upload ${file.name}.${reason}`, "error");
		}
	}
	progress(undefined);
	if (done > 0) toastState.show(SHELL, `Uploaded ${fileCount(done)}`, "success");
}
