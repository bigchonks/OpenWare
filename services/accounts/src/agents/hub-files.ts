import type { HubStorage } from "./hub.ts";

/** A file on its way between an AI app's computer and a page. */
export interface HubFile {
	id: string;
	name: string;
	/** The secret in its address. */
	key: string;
	/** Left out until its contents are there. */
	size?: number;
	expires: number;
}

const FILE = "file:";
const PART = "part:";
/** Less than the 2 MB a Durable Object keeps under one key. */
const PART_BYTES = 1024 * 1024;
const KEPT_MS = 10 * 60_000;
const MOST = 10;

/** The files in transit, which are gone after ten minutes. */
export class HubFiles {
	private readonly storage: HubStorage;

	constructor(storage: HubStorage) {
		this.storage = storage;
	}

	private async all(): Promise<HubFile[]> {
		return [...(await this.storage.list<HubFile>({ prefix: FILE })).values()].sort(
			(a, b) => b.expires - a.expires,
		);
	}

	private async drop(files: HubFile[]): Promise<void> {
		for (const { id } of files) {
			const parts = await this.storage.list({ prefix: `${PART}${id}:` });
			await this.storage.delete([`${FILE}${id}`, ...parts.keys()]);
		}
	}

	/** Deletes what is over, and comes back for the rest. */
	async sweep(): Promise<void> {
		const all = await this.all();
		const over = all.filter(({ expires }) => expires <= Date.now());
		await this.drop(over);
		const next = all.filter((file) => !over.includes(file)).at(-1);
		if (next !== undefined) await this.storage.setAlarm(next.expires);
	}

	/** Makes room for a file of this name, in place of an earlier one. */
	async expect(name: string): Promise<HubFile> {
		const all = await this.all();
		const kept = all.filter((file) => file.name !== name).slice(0, MOST - 1);
		await this.drop(all.filter((file) => !kept.includes(file)));
		const key = crypto.randomUUID().replaceAll("-", "");
		const file = { id: crypto.randomUUID(), name, key, expires: Date.now() + KEPT_MS };
		await this.storage.put(`${FILE}${file.id}`, file);
		await this.storage.setAlarm(kept.at(-1)?.expires ?? file.expires);
		return file;
	}

	async find(id: string, key: string): Promise<HubFile | undefined> {
		const file = await this.storage.get<HubFile>(`${FILE}${id}`);
		return file !== undefined && file.key === key && file.expires > Date.now() ? file : undefined;
	}

	async named(name: string): Promise<HubFile | undefined> {
		return (await this.all()).find(
			(file) => file.name === name && file.size !== undefined && file.expires > Date.now(),
		);
	}

	async write(file: HubFile, contents: Uint8Array): Promise<void> {
		for (let at = 0; at < contents.length; at += PART_BYTES)
			await this.storage.put(
				`${PART}${file.id}:${String(at / PART_BYTES).padStart(4, "0")}`,
				contents.slice(at, at + PART_BYTES),
			);
		await this.storage.put(`${FILE}${file.id}`, { ...file, size: contents.length });
	}

	async read(file: HubFile): Promise<Uint8Array<ArrayBuffer>> {
		const contents = new Uint8Array(file.size ?? 0);
		let at = 0;
		const parts = await this.storage.list<Uint8Array>({ prefix: `${PART}${file.id}:` });
		for (const part of parts.values()) {
			contents.set(part, at);
			at += part.length;
		}
		return contents;
	}
}
