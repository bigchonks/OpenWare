import type { Openware } from "@openware/tool-sdk";
import type { AudioCloudFile, HeadlessFile } from "@openware/tool-sdk/headless";
import { type Command, command } from "../../model/command.ts";
import { onSessionStart, openInSession, saveFormat } from "../../model/session-parts.ts";
import { transport } from "../../model/transport.ts";

interface CloudStorage {
	save: (file: HeadlessFile, id?: string) => Promise<string>;
	open: (id?: string) => Promise<HeadlessFile | null>;
}

function sessionCloud(): CloudStorage {
	const files = new Map<string, HeadlessFile>();
	return {
		save: async (file, id = `cloud-${files.size + 1}`) => {
			files.set(id, file);
			return id;
		},
		open: async (id) => {
			if (id === undefined) return null;
			const file = files.get(id);
			if (file === undefined) throw new Error("The project is not in the cloud.");
			return file;
		},
	};
}
const openwareCloud = (openware: Openware): CloudStorage => ({
	save: (file, id) =>
		openware.cloud.save({
			name: file.name,
			data: file.bytes,
			type: "application/zip",
			...(id && { id }),
		}),
	open: async (id) => {
		const opened = await openware.cloud.open(id);
		return opened && { name: opened.name, bytes: new Uint8Array(opened.data) };
	},
});

let cloud = sessionCloud();
let savedIds = new Map<string, string>();
// A new session starts with an empty cloud; a restart in place keeps it.
onSessionStart((fresh) => {
	if (!fresh) return;
	cloud = sessionCloud();
	savedIds = new Map();
});

async function saveToCloud(): Promise<AudioCloudFile> {
	const file = saveFormat("project")?.({});
	if (file === undefined) throw new Error("The project cannot be saved.");
	const id = await cloud.save(file, savedIds.get(file.name));
	savedIds.set(file.name, id);
	return { id, name: file.name };
}
let askFirst = (opening: () => unknown): unknown => opening();
async function openFromCloud(id: unknown): Promise<void> {
	const file = await cloud.open(id === undefined ? undefined : String(id));
	if (file !== null) await askFirst(() => openInSession([file]));
}

export const saveToCloudCommand = command(
	"file.save-to-cloud",
	"Save To Cloud",
	undefined,
	saveToCloud,
);
export const openFromCloudCommand: Command = {
	...command("file.open-from-cloud", "Open From Cloud", undefined, ({ id }) => openFromCloud(id)),
	enabled: () => transport.state !== "Playing",
};
/** Save To Cloud, and Open From Cloud, which asks Save changes? through `asking` before it opens. */
export function cloudMenu(asking: typeof askFirst): Command[] {
	askFirst = asking;
	return [saveToCloudCommand, openFromCloudCommand];
}
/** Keeps cloud files in the signed-in person's Openware cloud storage. */
export function connectCloud(openware: Openware): void {
	cloud = openwareCloud(openware);
}
