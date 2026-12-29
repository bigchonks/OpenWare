import { accepts } from "@openware/tool-sdk/protocol";
import { type Folder, listCloudFiles, listFolders, type StoredFile } from "./cloud.ts";

/** A person's cloud files and the folders they are in. */
export interface Drive {
	files: StoredFile[];
	folders: Folder[];
}

/** `next`, with the items of `before` that are still the same, so what shows them stays as it is. */
function carried<T extends { id: string }>(before: readonly T[], next: T[]): T[] {
	const known = new Map(before.map((item) => [item.id, item]));
	return next.map((item) => {
		const old = known.get(item.id);
		return old !== undefined && JSON.stringify(old) === JSON.stringify(item) ? old : item;
	});
}

export const carriedOver = (before: Drive | undefined, next: Drive): Drive =>
	before === undefined
		? next
		: { files: carried(before.files, next.files), folders: carried(before.folders, next.folders) };

/** Reads the drive, with only the files that match `accept`. */
export async function readDrive(accept: string[] = []): Promise<Drive> {
	const [files, folders] = await Promise.all([listCloudFiles(), listFolders()]);
	return { files: files.filter((file) => accepts(file, accept)), folders };
}

/** The folders that lead to `id`, from the top down to itself. Empty for the top. */
export function trail(folders: readonly Folder[], id: string | null): Folder[] {
	const found = folders.find((folder) => folder.id === id);
	return found === undefined ? [] : [...trail(folders, found.parent), found];
}

/** Where a folder is, as text, such as "Pictures / Trips". */
export const placeName = (folders: readonly Folder[], id: string | null): string =>
	trail(folders, id)
		.map((folder) => folder.name)
		.join(" / ");

/** What is directly in a folder, or at the top for null. */
export const inside = (drive: Drive, id: string | null): Drive => ({
	files: drive.files.filter((file) => file.folder === id),
	folders: drive.folders.filter((folder) => folder.parent === id),
});

/** Everything in a folder and in the folders inside it. */
export function within(drive: Drive, id: string): Drive {
	const here = inside(drive, id);
	const deeper = here.folders.map((folder) => within(drive, folder.id));
	return {
		files: [...here.files, ...deeper.flatMap((part) => part.files)],
		folders: [...here.folders, ...deeper.flatMap((part) => part.folders)],
	};
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export const named = <T extends { name: string }>(items: readonly T[], name: string) =>
	items.find((item) => same(item.name, name));

/** `name`, or with a number after it when something here has it already: "photo (2).png". */
export function freeName(name: string, taken: readonly { name: string }[]): string {
	const dot = name.lastIndexOf(".");
	const [start, end] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
	for (let copy = 1; ; copy++) {
		const candidate = copy === 1 ? name : `${start} (${copy})${end}`;
		if (named(taken, candidate) === undefined) return candidate;
	}
}
