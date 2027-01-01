import { type Json, withEdits } from "@openware/platform/state-edits";
import type { JsonValue } from "@openware/tool-sdk";
import { createRoot } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShellTool } from "../releases.ts";
import { ApiError } from "./api.ts";
import type { DeviceFiles } from "./session-files.ts";
import { sha256 } from "./session-saver.ts";
import { createSessions, defaultTitle, SAVE_DELAY_MS, sessionHref } from "./sessions.ts";
import { toastState } from "./toasts.ts";
import type {
	OpenedSession,
	SavedSession,
	SessionChanges,
	SessionContents,
	SessionFile,
	WorkSessionsApi,
} from "./work-sessions.ts";

const tool = (id: string, name: string) => ({ id, name, project: id }) as ShellTool;
const EDITOR = tool("audio-editor", "Audio editor");
const PDF = tool("pdf-toolkit", "PDF toolkit");
const SAVED_ID = "0b6f2c1e-8d2a-4c7e-9f00-3a1b2c3d4e5f";

/** The account's sessions, kept in memory. */
function account() {
	const stored = new Map<string, SavedSession & { state: unknown }>();
	const changes: (SessionChanges & { id: string })[] = [];
	const files = new Map<string, ArrayBuffer>();
	const uses = new Map<string, SessionFile[]>();
	const lacking = (id: string, named?: SessionFile[]) => {
		if (named !== undefined) uses.set(id, named);
		return (named ?? []).filter(({ hash }) => !files.has(hash)).map(({ hash }) => hash);
	};
	const writes: (SessionContents & { id: string; keepalive: boolean })[] = [];
	const reads: (string | undefined)[] = [];
	/** Other people's documents, by the link that opens each. */
	const foreign = new Map<string, { link: string; status: number; document: OpenedSession }>();
	const foreignFiles = new Map<string, ArrayBuffer>();
	let failing: ApiError | undefined;
	let refusing: ApiError | undefined;
	const remote: WorkSessionsApi = {
		list: async () => [...stored.values()].map(({ state: _, ...listed }) => listed),
		read: async (id, shared) => {
			reads.push(shared);
			const theirs = foreign.get(id);
			if (theirs !== undefined && shared !== undefined) {
				if (theirs.link !== shared) throw new ApiError(theirs.status, "NOT_FOUND", "Not shared");
				return theirs.document;
			}
			const found = stored.get(id);
			if (found === undefined) throw new ApiError(404, "NOT_FOUND", "No such session");
			const held = (uses.get(id) ?? []).filter(({ hash }) => files.has(hash));
			return { ...found, state: found.state as JsonValue, files: held };
		},
		write: async (id, contents, keepalive = false) => {
			if (failing !== undefined) throw failing;
			writes.push({ id, keepalive, ...contents });
			const listed = { id, tool: contents.tool, title: contents.title, size: 1, createdAt: 1 };
			stored.set(id, { ...listed, modifiedAt: writes.length, state: contents.state });
			return { ...listed, modifiedAt: writes.length, missing: lacking(id, contents.files) };
		},
		change: async (id, change) => {
			if (failing !== undefined) throw failing;
			const found = stored.get(id);
			if (found === undefined || (await sha256(JSON.stringify(found.state))) !== change.base)
				throw new ApiError(409, "CONFLICT", "The session is not as it was");
			changes.push({ id, ...change });
			found.state = withEdits(found.state as Json, change.edits);
			const { state: _, ...listed } = found;
			return { ...listed, missing: lacking(id, change.files) };
		},
		addFile: async (_, hash, data) => {
			if (refusing !== undefined) throw refusing;
			files.set(hash, data);
		},
		readFile: async (hash) => files.get(hash) as ArrayBuffer,
		readSharedFile: async (hash) => foreignFiles.get(hash) as ArrayBuffer,
		connect: () => {
			throw new Error("There are no rooms here");
		},
		remove: async (id) => {
			stored.delete(id);
		},
	};
	const fail = (error?: ApiError) => (failing = error);
	const refuseFiles = (error?: ApiError) => (refusing = error);
	return {
		remote,
		stored,
		writes,
		changes,
		files,
		fail,
		refuseFiles,
		foreign,
		foreignFiles,
		reads,
	};
}

/** The files apps keep on the device, in memory. */
function device() {
	const held = new Map<string, ArrayBuffer>();
	const files: DeviceFiles = {
		paths: async () => new Set(held.keys()),
		fingerprint: async (_, path) => {
			const data = held.get(path);
			return data === undefined ? null : { hash: await sha256(data), size: data.byteLength };
		},
		read: async (_, path) => held.get(path) ?? null,
		write: async (_, path, data) => void held.set(path, data),
	};
	return { held, files };
}

function setup(signedIn = true, cloud = account()) {
	const here = device();
	let user = signedIn;
	return createRoot((dispose) => ({
		cloud,
		here: here.held,
		dispose,
		signIn: (now: boolean) => {
			user = now;
		},
		store: createSessions(
			cloud.remote,
			{ signedIn: () => user, known: async () => {}, liveOn: () => false },
			here.files,
		),
	}));
}

const buffer = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
/** Lets a save settle and everything it starts finish. */
async function settle(ms = SAVE_DELAY_MS) {
	await vi.advanceTimersByTimeAsync(ms);
	vi.useRealTimers();
	await new Promise((resolve) => setTimeout(resolve, 200));
	vi.useFakeTimers();
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("defaultTitle", () => {
	it("names the first session after its app and numbers the next", () => {
		expect(defaultTitle("PDF toolkit", new Set())).toBe("PDF toolkit");
		expect(defaultTitle("PDF toolkit", new Set(["PDF toolkit"]))).toBe("PDF toolkit 2");
		expect(defaultTitle("PDF toolkit", new Set(["PDF toolkit", "PDF toolkit 3"]))).toBe(
			"PDF toolkit 2",
		);
	});
});

describe("sessions", () => {
	it("starts a new numbered session for an address without one, and keeps both running", async () => {
		const { store } = setup();
		const first = await store.show(PDF, null);
		const second = await store.show(PDF, null);
		expect(first).not.toBe(second);
		expect(store.open().map((session) => session.title())).toEqual([
			"PDF toolkit",
			"PDF toolkit 2",
		]);
		expect(store.active()).toBe(second);
		expect(await store.show(PDF, first)).toBe(first);
		expect(store.open()).toHaveLength(2);
		expect(sessionHref({ id: first, tool: PDF })).toBe(`/t/pdf-toolkit?session=${first}`);
	});

	it("uploads an app's state once changes settle, with the name the app gives", async () => {
		const { store, cloud } = setup();
		const session = store.find(await store.show(EDITOR, null));
		session?.save({ clips: 1 });
		session?.save({ clips: 2 }, "Interview mix");
		expect(session?.status()).toBe("saving");
		expect(cloud.writes).toHaveLength(0);

		await settle();
		expect(cloud.writes).toEqual([
			{
				id: session?.id,
				keepalive: false,
				tool: "audio-editor",
				title: "Interview mix",
				state: { clips: 2 },
				files: [],
			},
		]);
		expect(session?.status()).toBe("saved");
		expect(session?.title()).toBe("Interview mix");
		expect(store.saved().map((saved) => saved.title)).toEqual(["Interview mix"]);
	});

	it("opens a saved session from its address with its state, and a new one for an unknown id", async () => {
		const { store, cloud } = setup();
		cloud.stored.set(SAVED_ID, {
			id: SAVED_ID,
			tool: "audio-editor",
			title: "Podcast",
			size: 10,
			createdAt: 1,
			modifiedAt: 1,
			state: { clips: 4 },
		});
		const resumed = store.find(await store.show(EDITOR, SAVED_ID));
		expect(resumed?.id).toBe(SAVED_ID);
		expect(resumed?.current()).toEqual({ clips: 4 });
		expect(resumed?.title()).toBe("Podcast");
		expect(resumed?.status()).toBe("saved");

		const unknown = await store.show(PDF, "f0f0f0f0-0000-4000-8000-000000000000");
		expect(unknown).not.toBe("f0f0f0f0-0000-4000-8000-000000000000");
		expect(store.find(unknown)?.current()).toBeNull();
		// A saved session of another app is not opened in this one.
		expect(await store.show(PDF, SAVED_ID)).not.toBe(SAVED_ID);
	});

	it("keeps a signed-out session in the tab, and uploads it after signing in", async () => {
		const { store, cloud, signIn } = setup(false);
		const session = store.find(await store.show(PDF, null));
		session?.save({ pages: [1] });
		await settle();
		expect(session?.status()).toBe("unsaved");
		expect(cloud.writes).toHaveLength(0);

		signIn(true);
		store.accountChanged(true);
		await settle(0);
		expect(cloud.writes.map((write) => write.state)).toEqual([{ pages: [1] }]);
		expect(session?.status()).toBe("saved");
	});

	it("says why an upload failed and sends the state again after the next change", async () => {
		const { store, cloud } = setup();
		const session = store.find(await store.show(PDF, null));
		cloud.fail(new ApiError(413, "QUOTA_EXCEEDED", "Your 1 GB of cloud storage is full"));
		session?.save({ pages: [1] });
		await settle();
		expect(session?.status()).toBe("failed");
		expect(session?.problem()).toBe("Your 1 GB of cloud storage is full");

		cloud.fail(undefined);
		session?.save({ pages: [1, 2] });
		await settle();
		expect(session?.status()).toBe("saved");
		expect(cloud.writes.map((write) => write.state)).toEqual([{ pages: [1, 2] }]);
	});

	it("sends waiting state when closed or when the page is hidden", async () => {
		const { store, cloud } = setup();
		const first = store.find(await store.show(PDF, null));
		const second = store.find(await store.show(PDF, null));
		first?.save({ pages: [1] });
		second?.save({ pages: [2] });
		store.close(first?.id ?? "");
		store.flush(true);
		await settle(0);
		// The page may close at any moment, so what is sent then goes first.
		expect(cloud.writes.map((write) => [write.state, write.keepalive])).toEqual([
			[{ pages: [2] }, true],
			[{ pages: [1] }, false],
		]);
		expect(store.open()).toEqual([second]);
		expect(store.active()).toBe(second?.id);
	});

	it("deletes a session from the account and ends it in the tab", async () => {
		const { store, cloud } = setup();
		const session = store.find(await store.show(PDF, null));
		session?.save({ pages: [1] });
		await settle();
		await store.remove(session?.id ?? "");
		expect(store.open()).toHaveLength(0);
		expect(store.saved()).toHaveLength(0);
		expect(cloud.stored.size).toBe(0);
	});

	it("goes to the open session of an app shown last, or starts one", async () => {
		const { store } = setup();
		expect(store.hrefFor("pdf-toolkit")).toBe("/t/pdf-toolkit");
		const first = await store.show(PDF, null);
		await store.show(PDF, null);
		await store.show(EDITOR, null);
		await store.show(PDF, first);
		expect(store.hrefFor("pdf-toolkit")).toBe(`/t/pdf-toolkit?session=${first}`);
		expect(store.latest()?.id).toBe(first);
	});
});

// Files of a document are named by their SHA-256: here of "beach", "a clip" and "a beach".
const BEACH = "ab36e84344729d2bc762ee67e55bb3ceb69fdcfd7585a792b220c2a7cd1e6c0d";
const CLIP = "e899537b4c9149cd5edb2000ea1e14f1d8eb76be0ceec7868ad01c7e389eb5b9";
const A_BEACH = "dee840f504cbe2e6d632477a2f6fb466a1f5a8cdc13d8fbddaffcf437213784a";

describe("documents with files in them", () => {
	const beach = { name: "beach.png", scratch: `files/${BEACH}.png` };
	const clip = { name: "holiday.mp4", scratch: `files/${CLIP}.mp4` };
	const deck = (text: string, ...files: object[]): JsonValue =>
		({ text: `${"word ".repeat(2000)}${text}`, parts: files }) as unknown as JsonValue;

	it("sends the whole state once, then only what changed, and each file once", async () => {
		const { store, cloud, here } = setup();
		here.set(beach.scratch, buffer("beach"));
		const session = store.find(await store.show(PDF, null));
		session?.save(deck("one", beach));
		await settle();
		expect(cloud.writes).toHaveLength(1);
		expect([...cloud.files.values()].map((data) => data.byteLength)).toEqual([5]);
		expect(session?.files()).toEqual({ sending: undefined, problem: undefined });

		here.set(clip.scratch, buffer("a clip"));
		session?.save(deck("two", beach, clip));
		await settle();
		expect(cloud.writes).toHaveLength(1);
		expect(JSON.stringify(cloud.changes).length).toBeLessThan(1000);
		expect(cloud.stored.get(session?.id ?? "")?.state).toEqual(deck("two", beach, clip));
		expect(cloud.files.size).toBe(2);
		expect(session?.status()).toBe("saved");
	});

	it("sends the whole state again when the account has another one", async () => {
		const { store, cloud } = setup();
		const session = store.find(await store.show(PDF, null));
		session?.save(deck("one"));
		await settle();
		const stored = cloud.stored.get(session?.id ?? "");
		if (stored !== undefined) stored.state = "changed elsewhere";
		session?.save(deck("two"));
		await settle();
		expect([cloud.writes.length, cloud.changes.length]).toEqual([2, 0]);
		expect(cloud.stored.get(session?.id ?? "")?.state).toEqual(deck("two"));
	});

	it("opens complete on another computer, which then keeps the files itself", async () => {
		const first = setup();
		first.here.set(beach.scratch, buffer("beach"));
		const id = await first.store.show(PDF, null);
		first.store.find(id)?.save(deck("one", beach));
		await settle();

		const second = setup(true, first.cloud);
		const session = second.store.find(await second.store.show(PDF, id));
		expect(session?.current()).toEqual(deck("one", beach));
		const data = await session?.file(beach.scratch);
		expect(new TextDecoder().decode(data ?? undefined)).toBe("beach");
		expect(second.here.has(beach.scratch)).toBe(true);
		expect(await session?.file("files/none.png")).toBeNull();

		// A change made there leaves the files as they are.
		second.here.clear();
		session?.save(deck("two", beach));
		await settle();
		expect(first.cloud.changes.at(-1)?.files).toHaveLength(1);
		expect(first.cloud.writes).toHaveLength(1);
	});

	it("sends no other file of the app, even when the document names it", async () => {
		const { store, cloud, here } = setup();
		here.set("words.json", buffer("my own words"));
		const session = store.find(await store.show(PDF, null));
		session?.save(deck("one", { name: "photo.png", scratch: "words.json" }, ["words.json"]));
		await settle();
		expect(session?.status()).toBe("saved");
		expect(cloud.files.size).toBe(0);
	});

	it("sends the files of an earlier document once it is opened where they are", async () => {
		const { store, cloud, here } = setup();
		here.set(beach.scratch, buffer("beach"));
		const listed = { id: SAVED_ID, tool: PDF.id, title: "Old", size: 1, createdAt: 1 };
		cloud.stored.set(SAVED_ID, { ...listed, modifiedAt: 1, state: deck("one", beach) });
		await store.show(PDF, SAVED_ID);
		await settle(0);
		expect(cloud.files.size).toBe(1);
	});

	it("saves the text and says which file is only on this device, once", async () => {
		const { store, cloud, here } = setup();
		here.set(clip.scratch, buffer("a clip"));
		cloud.refuseFiles(new ApiError(413, "QUOTA_EXCEEDED", "Your 1 GB of cloud storage is full"));
		const session = store.find(await store.show(PDF, null));
		const before = toastState.toasts().length;
		session?.save(deck("one", clip), "Trip");
		await settle();
		const problem = "holiday.mp4 is only on this device. Your 1 GB of cloud storage is full.";
		expect([session?.status(), session?.files().problem]).toEqual(["saved", problem]);
		session?.save(deck("two", clip));
		await settle();
		const said = toastState.toasts().slice(before);
		expect(said.map((toast) => toast.message)).toEqual([`Trip: ${problem}`]);

		session?.save(deck("two"));
		await settle();
		expect(session?.files().problem).toBeUndefined();
	});
});

describe("another person's document", () => {
	const THEIRS = "1c6f2c1e-8d2a-4c7e-9f00-3a1b2c3d4e5f";
	const PATH = `files/${A_BEACH}.png`;

	async function shared() {
		const cloud = account();
		const data = buffer("a beach");
		const hash = await sha256(data);
		cloud.foreignFiles.set(hash, data);
		cloud.foreign.set(THEIRS, {
			link: "token",
			status: 401,
			document: {
				id: THEIRS,
				tool: PDF.id,
				title: "Trip",
				size: 1,
				createdAt: 1,
				modifiedAt: 1,
				state: { page: 1, picture: { name: "beach.png", scratch: PATH } },
				files: [{ path: PATH, hash, size: data.byteLength }],
				owner: { name: "Ada" },
			},
		});
		return { cloud, hash };
	}

	it("opens with its files and never saves what changes, nor keeps its files here", async () => {
		const { cloud } = await shared();
		const { store, here } = setup(true, cloud);
		expect(await store.view(PDF, THEIRS, "token")).toBe(THEIRS);
		const session = store.find(THEIRS);
		expect([session?.title(), session?.status()]).toEqual(["Trip", "view"]);
		expect(sessionHref(session as NonNullable<typeof session>)).toBe(
			`/t/pdf-toolkit?session=${THEIRS}&shared=token`,
		);
		expect(new TextDecoder().decode((await session?.file(PATH)) ?? undefined)).toBe("a beach");
		expect(here.size).toBe(0);

		session?.save({ page: 2 }, "Mine now");
		store.flush(true);
		store.accountChanged(false);
		await settle();
		expect([session?.title(), session?.status()]).toEqual(["Trip", "view"]);
		expect([cloud.writes, cloud.changes]).toEqual([[], []]);
		// Files handed to the app go to a document the person can keep.
		expect(store.latest(PDF.id)).toBeUndefined();
		expect(store.latest()?.id).toBe(THEIRS);
	});

	it("is copied as it is on screen, with the files, into the account", async () => {
		const { cloud, hash } = await shared();
		const { store } = setup(true, cloud);
		await store.view(PDF, THEIRS, "token");
		const changed = { page: 7, picture: { name: "beach.png", scratch: PATH } };
		store.find(THEIRS)?.save(changed);
		const id = store.copy(THEIRS) as string;
		const copied = store.find(id);
		// The app may ask for the picture before the account has it.
		expect(await copied?.file(PATH)).toBe(cloud.foreignFiles.get(hash));
		await settle();
		expect(copied?.status()).toBe("saved");
		expect(copied?.viewed).toBeUndefined();
		expect(cloud.stored.get(id)).toMatchObject({ title: "Trip", state: changed });
		expect(cloud.files.get(hash)).toBeDefined();
	});

	it("gives no file under the name of one the app keeps for itself", async () => {
		const { cloud, hash } = await shared();
		const document = cloud.foreign.get(THEIRS)?.document;
		document?.files?.push({ path: "words.json", hash, size: 7 });
		const { store } = setup(true, cloud);
		await store.view(PDF, THEIRS, "token");
		expect(await store.find(THEIRS)?.file("words.json")).toBeNull();
		const copied = store.find(store.copy(THEIRS) as string);
		expect(await copied?.file("words.json")).toBeNull();
	});

	it("does not give a file that is not what the document says", async () => {
		const { cloud, hash } = await shared();
		cloud.foreignFiles.set(hash, buffer("something else"));
		const { store } = setup(true, cloud);
		await store.view(PDF, THEIRS, "token");
		expect(await store.find(THEIRS)?.file(PATH)).toBeNull();
	});

	it("says why it does not open, and opens once somebody signs in", async () => {
		const { cloud } = await shared();
		const { store, signIn } = setup(false, cloud);
		expect(await store.view(PDF, THEIRS, "invite")).toBeNull();
		expect(store.refused()).toMatchObject({ id: THEIRS, reason: "sign-in" });
		expect(store.copy(THEIRS)).toBeUndefined();
		const theirs = cloud.foreign.get(THEIRS);
		if (theirs !== undefined) theirs.link = "invite";
		signIn(true);
		store.accountChanged(true);
		await settle();
		expect(store.refused()).toBeUndefined();
		expect(store.active()).toBe(THEIRS);

		expect(await store.view(EDITOR, THEIRS, "invite")).toBeNull();
		expect(store.refused()?.reason).toBe("not-shared");
		await store.show(EDITOR, null);
		expect(store.refused()).toBeUndefined();
	});

	it("is the person's own when it is theirs, whatever its address says", async () => {
		const { store, cloud } = setup();
		await cloud.remote.write(SAVED_ID, { tool: PDF.id, title: "Mine", state: 1 });
		expect(await store.view(PDF, SAVED_ID, "token")).toBe(SAVED_ID);
		expect(store.find(SAVED_ID)).toMatchObject({ viewed: undefined });
		expect(store.find(SAVED_ID)?.status()).toBe("saved");
	});
});

describe("saveNow", () => {
	it("answers whether the account has the session", async () => {
		const { store, cloud } = setup();
		const id = await store.show(PDF, null);
		expect(await store.saveNow(id)).toBe(false);
		store.find(id)?.save({ page: 1 });
		vi.useRealTimers();
		expect(await store.saveNow(id)).toBe(true);
		expect(cloud.writes).toHaveLength(1);
		store.find(id)?.save({ page: 2 });
		cloud.fail(new ApiError(500, "INTERNAL", "down"));
		expect(await store.saveNow(id)).toBe(false);
		expect(await store.saveNow("elsewhere")).toBe(false);
	});
});
