import { createRoot } from "solid-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredFile } from "./services/scratch.ts";
import { createStoredFiles } from "./stored-files.ts";

const storage = vi.hoisted(() => ({ list: vi.fn<() => Promise<StoredFile[]>>() }));
vi.mock("./services/scratch.ts", () => ({ listAllScratch: storage.list }));
vi.mock("./releases.ts", () => ({
	releases: {
		find: (id: string) => (id === "viewer" ? { name: "A viewer", project: "viewing" } : undefined),
	},
}));

const create = () => createRoot(() => createStoredFiles());
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("stored files", () => {
	beforeEach(() => storage.list.mockReset());

	it("are grouped by app, sorted by app name and by path, with each app's total", async () => {
		storage.list.mockResolvedValue([
			{ tool: "viewer", path: "b.pdf", size: 2 },
			{ tool: "gone", path: "old.txt", size: 5 },
			{ tool: "viewer", path: "a.pdf", size: 1 },
		]);
		const stored = create();
		expect(stored.files()).toBeUndefined();
		await settle();
		expect(stored.failed()).toBe(false);
		expect(stored.files()).toEqual([
			{
				tool: "viewer",
				name: "A viewer",
				project: "viewing",
				files: [
					{ tool: "viewer", path: "a.pdf", size: 1 },
					{ tool: "viewer", path: "b.pdf", size: 2 },
				],
				used: 3,
			},
			{
				tool: "gone",
				name: "gone",
				project: "gone",
				files: [{ tool: "gone", path: "old.txt", size: 5 }],
				used: 5,
			},
		]);
	});

	it("group a large number of files of one app", async () => {
		const many = Array.from({ length: 20_000 }, (_, n) => ({
			tool: "viewer",
			path: `f${n}`,
			size: 1,
		}));
		storage.list.mockResolvedValue(many);
		const stored = create();
		await settle();
		expect(stored.files()?.[0]).toMatchObject({ tool: "viewer", used: 20_000 });
		expect(stored.files()?.[0]?.files).toHaveLength(20_000);
	});

	it("say that storage could not be read instead of throwing, and recover on a retry", async () => {
		storage.list.mockRejectedValueOnce(new Error("The operation is insecure."));
		storage.list.mockResolvedValue([{ tool: "viewer", path: "a.pdf", size: 1 }]);
		const stored = create();
		await settle();
		expect(stored.failed()).toBe(true);
		expect(stored.files()).toBeUndefined();

		await stored.refetch();
		expect(stored.failed()).toBe(false);
		expect(stored.files()).toHaveLength(1);
	});
});
