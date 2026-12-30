import {
	type BinaryData,
	OpenwareError,
	type ScratchEntry,
	type ScratchUsage,
} from "@openware/tool-sdk";
import { byteLength, SCRATCH_MAX_FILES, toArrayBuffer } from "@openware/tool-sdk/protocol";

export const SCRATCH_QUOTA_BYTES = 1024 * 1024 * 1024;

const DB_NAME = "openware-scratch";
const FILES = "files";
const ENTRIES = "entries";

interface EntryRecord {
	tool: string;
	path: string;
	size: number;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

let database: Promise<IDBDatabase> | undefined;

/** Drops a connection that failed or closed, unless a newer one has already taken its place. */
function forget(connection: Promise<IDBDatabase>): void {
	if (database === connection) database = undefined;
}

/**
 * The page's one connection, opened on first use. A failed open is not kept, and a connection the
 * browser drops, or that another tab needs closed to clear or upgrade the database, is replaced on
 * the next call, so storage recovers without a reload.
 */
function open(): Promise<IDBDatabase> {
	if (database !== undefined) return database;
	const connection = new Promise<IDBDatabase>((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, 1);
		req.onupgradeneeded = () => {
			req.result.createObjectStore(FILES);
			req.result.createObjectStore(ENTRIES).createIndex("tool", "tool");
		};
		req.onsuccess = () => {
			const db = req.result;
			db.onclose = () => forget(connection);
			db.onversionchange = () => {
				db.close();
				forget(connection);
			};
			resolve(db);
		};
		req.onerror = () => reject(req.error);
	});
	database = connection;
	connection.catch(() => forget(connection));
	return connection;
}

const isClosed = (error: unknown): boolean =>
	typeof error === "object" &&
	error !== null &&
	"name" in error &&
	error.name === "InvalidStateError";

/**
 * Starts a transaction, on a new connection when the one at hand turns out to be closed. Nothing
 * has run by then, so starting again cannot repeat a write.
 */
async function begin(mode: IDBTransactionMode): Promise<IDBTransaction> {
	const connection = open();
	const db = await connection;
	try {
		return db.transaction([FILES, ENTRIES], mode);
	} catch (error) {
		if (!isClosed(error)) throw error;
		forget(connection);
		return (await open()).transaction([FILES, ENTRIES], mode);
	}
}

async function transaction<T>(
	mode: IDBTransactionMode,
	run: (tx: IDBTransaction) => Promise<T>,
): Promise<T> {
	const tx = await begin(mode);
	const done = new Promise<void>((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onabort = () => reject(tx.error);
	});
	try {
		const result = await run(tx);
		await done;
		return result;
	} catch (error) {
		done.catch(() => undefined);
		throw error;
	}
}

const entriesOf = (tx: IDBTransaction, tool: string): Promise<EntryRecord[]> =>
	request(tx.objectStore(ENTRIES).index("tool").getAll(tool));

const sum = (entries: EntryRecord[]): number =>
	entries.reduce((total, entry) => total + entry.size, 0);

const overQuota = () => new OpenwareError("QUOTA_EXCEEDED", "Scratch storage quota exceeded");

/** What files hold, as far as it was asked for since they were last written in this tab. */
const fingerprints = new Map<string, Promise<{ hash: string; size: number } | null>>();
const fileKey = (tool: string, path: string) => `${tool} ${path}`;

/** The SHA-256 and the size of what a tool's file holds, or null when there is no such file. */
export function fingerprint(
	tool: string,
	path: string,
): Promise<{ hash: string; size: number } | null> {
	const key = fileKey(tool, path);
	const known = fingerprints.get(key);
	if (known !== undefined) return known;
	const made = createScratch(tool)
		.read(path)
		.then(async (data) => {
			if (data === null) return null;
			const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
			const hash = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
			return { hash, size: data.byteLength };
		});
	fingerprints.set(key, made);
	made.then(
		(found) => found === null && fingerprints.delete(key),
		() => fingerprints.delete(key),
	);
	return made;
}

/**
 * Per-tool scratch storage in the shell's IndexedDB. Paths are validated by the dispatcher. A tool
 * may keep `quota` bytes in at most `maxFiles` files: empty files cost no bytes, so the bytes alone
 * would not bound what a tool stores or what the Files page has to list.
 */
export function createScratch(
	tool: string,
	quota = SCRATCH_QUOTA_BYTES,
	maxFiles = SCRATCH_MAX_FILES,
) {
	return {
		read: (path: string): Promise<ArrayBuffer | null> =>
			transaction(
				"readonly",
				async (tx) => (await request(tx.objectStore(FILES).get([tool, path]))) ?? null,
			),
		async write(path: string, data: BinaryData): Promise<void> {
			// Refused before the bytes are read, so a Blob this large is not copied into memory first.
			if (byteLength(data) > quota) throw overQuota();
			const bytes = await toArrayBuffer(data);
			fingerprints.delete(fileKey(tool, path));
			await transaction("readwrite", async (tx) => {
				const entries = await entriesOf(tx, tool);
				const previous = entries.find((entry) => entry.path === path);
				if (previous === undefined && entries.length >= maxFiles) {
					tx.abort();
					throw new OpenwareError(
						"QUOTA_EXCEEDED",
						`Scratch storage holds at most ${maxFiles} files`,
					);
				}
				if (sum(entries) - (previous?.size ?? 0) + bytes.byteLength > quota) {
					tx.abort();
					throw overQuota();
				}
				tx.objectStore(FILES).put(bytes, [tool, path]);
				tx.objectStore(ENTRIES).put({ tool, path, size: bytes.byteLength }, [tool, path]);
			}).catch((error: unknown) => {
				throw error instanceof OpenwareError
					? error
					: new OpenwareError("UNAVAILABLE", "Scratch storage is unavailable");
			});
		},
		delete(path: string): Promise<void> {
			fingerprints.delete(fileKey(tool, path));
			return transaction("readwrite", async (tx) => {
				tx.objectStore(FILES).delete([tool, path]);
				tx.objectStore(ENTRIES).delete([tool, path]);
			});
		},
		list: (): Promise<ScratchEntry[]> =>
			transaction("readonly", async (tx) =>
				(await entriesOf(tx, tool)).map(({ path, size }) => ({ path, size })),
			),
		usage: (): Promise<ScratchUsage> =>
			transaction("readonly", async (tx) => ({ used: sum(await entriesOf(tx, tool)), quota })),
	};
}

export interface StoredFile {
	tool: string;
	path: string;
	size: number;
}

/** Every tool's scratch files, for the shell's file browser and storage settings. */
export function listAllScratch(): Promise<StoredFile[]> {
	return transaction("readonly", async (tx) => {
		const entries = await request<EntryRecord[]>(tx.objectStore(ENTRIES).getAll());
		return entries.map(({ tool, path, size }) => ({ tool, path, size }));
	});
}

export function clearScratch(tool: string): Promise<void> {
	fingerprints.clear();
	return transaction("readwrite", async (tx) => {
		for (const { path } of await entriesOf(tx, tool)) {
			tx.objectStore(FILES).delete([tool, path]);
			tx.objectStore(ENTRIES).delete([tool, path]);
		}
	});
}
