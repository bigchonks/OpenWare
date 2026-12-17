import { createRoot } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShellTool } from "../releases.ts";
import { ApiError } from "./api.ts";
import { createSessions, defaultTitle, SAVE_DELAY_MS, sessionHref } from "./sessions.ts";
import type { SavedSession, SessionContents, WorkSessionsApi } from "./work-sessions.ts";

const tool = (id: string, name: string) => ({ id, name, project: id }) as ShellTool;
const EDITOR = tool("audio-editor", "Audio editor");
const PDF = tool("pdf-toolkit", "PDF toolkit");
const SAVED_ID = "0b6f2c1e-8d2a-4c7e-9f00-3a1b2c3d4e5f";

/** The account's sessions, kept in memory. */
function account() {
	const stored = new Map<string, SavedSession & { state: unknown }>();
	const writes: (SessionContents & { id: string; keepalive: boolean })[] = [];
	let failing: ApiError | undefined;
	const remote: WorkSessionsApi = {
		list: async () => [...stored.values()].map(({ state: _, ...listed }) => listed),
		read: async (id) => {
			const found = stored.get(id);
			if (found === undefined) throw new ApiError(404, "NOT_FOUND", "No such session");
			return found as SavedSession & { state: null };
		},
		write: async (id, contents, keepalive = false) => {
			if (failing !== undefined) throw failing;
			writes.push({ id, keepalive, ...contents });
			const listed = { id, tool: contents.tool, title: contents.title, size: 1, createdAt: 1 };
			stored.set(id, { ...listed, modifiedAt: writes.length, state: contents.state });
			return { ...listed, modifiedAt: writes.length };
		},
		remove: async (id) => {
			stored.delete(id);
		},
	};
	return { remote, stored, writes, fail: (error?: ApiError) => (failing = error) };
}

function setup(signedIn = true) {
	const cloud = account();
	let user = signedIn;
	return createRoot((dispose) => ({
		cloud,
		dispose,
		signIn: (now: boolean) => {
			user = now;
		},
		store: createSessions(
			cloud.remote,
			() => user,
			async () => {},
		),
	}));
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

		await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
		expect(cloud.writes).toEqual([
			{
				id: session?.id,
				keepalive: false,
				tool: "audio-editor",
				title: "Interview mix",
				state: { clips: 2 },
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
		await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
		expect(session?.status()).toBe("unsaved");
		expect(cloud.writes).toHaveLength(0);

		signIn(true);
		store.accountChanged(true);
		await vi.advanceTimersByTimeAsync(0);
		expect(cloud.writes.map((write) => write.state)).toEqual([{ pages: [1] }]);
		expect(session?.status()).toBe("saved");
	});

	it("says why an upload failed and sends the state again after the next change", async () => {
		const { store, cloud } = setup();
		const session = store.find(await store.show(PDF, null));
		cloud.fail(new ApiError(413, "QUOTA_EXCEEDED", "Your 1 GB of cloud storage is full"));
		session?.save({ pages: [1] });
		await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
		expect(session?.status()).toBe("failed");
		expect(session?.problem()).toBe("Your 1 GB of cloud storage is full");

		cloud.fail(undefined);
		session?.save({ pages: [1, 2] });
		await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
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
		await vi.advanceTimersByTimeAsync(0);
		expect(cloud.writes.map((write) => [write.state, write.keepalive])).toEqual([
			[{ pages: [1] }, false],
			[{ pages: [2] }, true],
		]);
		expect(store.open()).toEqual([second]);
		expect(store.active()).toBe(second?.id);
	});

	it("deletes a session from the account and ends it in the tab", async () => {
		const { store, cloud } = setup();
		const session = store.find(await store.show(PDF, null));
		session?.save({ pages: [1] });
		await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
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
