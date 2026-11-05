import { type BinaryData, type ScratchEntry, type ScratchUsage, SuiteError } from "@suite/tool-sdk";
import { toArrayBuffer } from "@suite/tool-sdk/protocol";

export const SCRATCH_QUOTA_BYTES = 50 * 1024 * 1024;

const DB_NAME = "suite-scratch";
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

function open(): Promise<IDBDatabase> {
	database ??= new Promise((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, 1);
		req.onupgradeneeded = () => {
			req.result.createObjectStore(FILES);
			req.result.createObjectStore(ENTRIES).createIndex("tool", "tool");
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
	return database;
}

async function transaction<T>(
	mode: IDBTransactionMode,
	run: (tx: IDBTransaction) => Promise<T>,
): Promise<T> {
	const tx = (await open()).transaction([FILES, ENTRIES], mode);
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

/** Per-tool scratch storage in the shell's IndexedDB. Paths are validated by the dispatcher. */
export function createScratch(tool: string, quota = SCRATCH_QUOTA_BYTES) {
	return {
		read: (path: string): Promise<ArrayBuffer | null> =>
			transaction(
				"readonly",
				async (tx) => (await request(tx.objectStore(FILES).get([tool, path]))) ?? null,
			),
		async write(path: string, data: BinaryData): Promise<void> {
			const bytes = await toArrayBuffer(data);
			await transaction("readwrite", async (tx) => {
				const entries = await entriesOf(tx, tool);
				const previous = entries.find((entry) => entry.path === path)?.size ?? 0;
				if (sum(entries) - previous + bytes.byteLength > quota) {
					tx.abort();
					throw new SuiteError("QUOTA_EXCEEDED", "Scratch storage quota exceeded");
				}
				tx.objectStore(FILES).put(bytes, [tool, path]);
				tx.objectStore(ENTRIES).put({ tool, path, size: bytes.byteLength }, [tool, path]);
			}).catch((error: unknown) => {
				throw error instanceof SuiteError
					? error
					: new SuiteError("UNAVAILABLE", "Scratch storage is unavailable");
			});
		},
		delete: (path: string): Promise<void> =>
			transaction("readwrite", async (tx) => {
				tx.objectStore(FILES).delete([tool, path]);
				tx.objectStore(ENTRIES).delete([tool, path]);
			}),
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
	return transaction("readwrite", async (tx) => {
		for (const { path } of await entriesOf(tx, tool)) {
			tx.objectStore(FILES).delete([tool, path]);
			tx.objectStore(ENTRIES).delete([tool, path]);
		}
	});
}
