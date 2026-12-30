import { open, seal, sealedSize } from "./file-cipher.ts";
import type { ObjectStore } from "./object-store.ts";

const folder = (userId: string) => `users/${userId}/`;
export const fileName = (userId: string, fileId: string) => `${folder(userId)}${fileId}`;
/** Beside the user's files, which are named by a bare id. */
export const workSessionName = (userId: string, id: string) =>
	`${folder(userId)}work-sessions/${id}`;

/** A file inside a work session, under the id the account has it by. */
export const sessionFileName = (userId: string, id: string) =>
	`${folder(userId)}session-files/${id}`;

/** The contents of users' files and work sessions, sealed before they go to the storage. */
export class UserFiles {
	private readonly store: ObjectStore;
	private readonly master: CryptoKey;

	constructor(store: ObjectStore, master: CryptoKey) {
		this.store = store;
		this.master = master;
	}

	async get(name: string): Promise<ReadableStream<Uint8Array> | null> {
		const stored = await this.store.get(name);
		return stored === null ? null : open(this.master, name, stored);
	}

	/** Stores contents of `size` bytes, as they arrive when they are a stream. */
	async put(
		name: string,
		contents: Uint8Array<ArrayBuffer> | ReadableStream<Uint8Array>,
		size: number,
	): Promise<void> {
		const source =
			contents instanceof Uint8Array
				? (new Response(contents).body ?? new Blob([]).stream())
				: contents;
		await this.store.put(name, seal(this.master, name, source, size), sealedSize(size));
	}

	delete(name: string): Promise<void> {
		return this.store.delete(name);
	}

	deleteMany(names: string[]): Promise<void> {
		return this.store.deleteMany(names);
	}

	deleteAccount(userId: string): Promise<void> {
		return this.store.deleteAll(folder(userId));
	}
}
