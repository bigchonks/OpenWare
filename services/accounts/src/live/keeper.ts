import type { Json } from "@openware/platform/state-edits";
import { QuotaError } from "../limits.ts";
import type { WorkSessionRecord } from "../session-store.ts";
import type { AccountStore } from "../store.ts";
import { sessionFileName, type UserFiles, workSessionName } from "../user-files.ts";
import type { Keeper, Position, SaveResult } from "./room.ts";

/** Where a room keeps its document's version: the storage of its Durable Object. */
export interface PositionStorage {
	get(key: string): Promise<unknown>;
	put(key: string, value: unknown): Promise<void>;
}

/** The document changed in the account since the room last saved it. */
class ChangedError extends Error {}

const POSITION = "position";

/** Keeps a room's document in its owner's account, as a save of the shell does. */
export function accountKeeper(
	id: string,
	storage: PositionStorage,
	files: UserFiles,
	/** Runs work with a connection to the database, which ends with it. */
	withStore: <T>(work: (store: AccountStore) => Promise<T>) => Promise<T>,
): Keeper {
	async function save(
		store: AccountStore,
		{ ownerId, session }: { ownerId: string; session: WorkSessionRecord },
		document: Parameters<Keeper["save"]>[0],
	): Promise<SaveResult> {
		const bytes = new TextEncoder().encode(document.text);
		const { tool } = session;
		const saved = await store.sessions.save(
			ownerId,
			{ id, tool, title: document.title, files: document.files },
			async (modifiedAt) => {
				if (modifiedAt === null) throw new Error("The document was deleted");
				if (modifiedAt !== document.modifiedAt) throw new ChangedError();
				return bytes;
			},
			(state) => files.put(workSessionName(ownerId, id), state, state.byteLength),
		);
		if (saved === null) return { result: "gone" };
		if (saved.unused.length > 0)
			await files
				.deleteMany(saved.unused.map((file) => sessionFileName(ownerId, file)))
				.catch((error: unknown) => console.error("Unused files not deleted:", error));
		return { result: "saved", modifiedAt: saved.session.modifiedAt };
	}

	return {
		load: () =>
			withStore(async (store) => {
				const held = await store.sessions.withOwner(id);
				if (held === null) return null;
				const [contents, kept] = await Promise.all([
					files.get(workSessionName(held.ownerId, id)),
					store.sessions.files(id),
				]);
				if (contents === null) return null;
				const { title, modifiedAt } = held.session;
				const state = (await new Response(contents).json()) as Json;
				return { state, title, modifiedAt, files: kept };
			}),
		save: (document) =>
			withStore(async (store) => {
				const held = await store.sessions.withOwner(id);
				if (held === null) return { result: "gone" };
				return save(store, held, document).catch((error: unknown): SaveResult => {
					if (error instanceof ChangedError) return { result: "changed" };
					if (!(error instanceof QuotaError)) throw error;
					const message = "The cloud storage of the document's owner is full";
					return { result: "refused", message, later: false };
				});
			}),
		position: async () => (await storage.get(POSITION)) as Position | undefined,
		setPosition: (position) => storage.put(POSITION, position),
	};
}
