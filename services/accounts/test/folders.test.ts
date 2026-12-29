import { strFromU8, unzipSync } from "fflate";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FOLDER_DEPTH, FOLDER_LIMIT } from "../src/folder-store.ts";
import { Browser, type TestApi, testApi } from "./api.ts";

let api: TestApi;
let ada: Browser;
let adaId: string;

beforeAll(async () => {
	api = await testApi();
});
beforeEach(async () => {
	ada = new Browser(api);
	adaId = (await (await ada.signUp("Ada")).json()).user.id;
});

const folder = async (name: string, parent: string | null = null, who = ada): Promise<string> =>
	(await who.json("POST", "/api/folders", { name, parent })).id;

const save = (name: string, into?: string, who = ada) =>
	who.request("POST", "/api/files", new TextEncoder().encode(name), {
		"X-File-Name": encodeURIComponent(name),
		"Content-Type": "text/plain",
		...(into === undefined ? {} : { "X-File-Folder": into }),
	});

const refused = async (answer: Promise<Response>) => {
	const response = await answer;
	return [response.status, (await response.json()).error.message];
};

/** Where every file is: the folder's id, or null. */
async function places(): Promise<Record<string, string | null>> {
	const files: { name: string; folder: string | null }[] = await ada.json("GET", "/api/files");
	return Object.fromEntries(files.map((file) => [file.name, file.folder]));
}

describe("folders", () => {
	it("hold files and other folders, and are listed by name", async () => {
		const pictures = await folder("pictures");
		const trips = await folder("Trips", pictures);
		await folder("Letters");
		await save("top.txt");
		await save("beach.png", trips);
		expect(await ada.json("GET", "/api/folders")).toEqual([
			{ id: expect.any(String), name: "Letters", parent: null },
			{ id: pictures, name: "pictures", parent: null },
			{ id: trips, name: "Trips", parent: pictures },
		]);
		expect(await places()).toEqual({ "top.txt": null, "beach.png": trips });
	});

	it("have names that differ within one place", async () => {
		const pictures = await folder("Pictures");
		const again = ada.request("POST", "/api/folders", { name: " PICTURES " });
		expect(await refused(again)).toEqual([409, "There is already a folder with that name here"]);
		expect(await folder("Pictures", pictures)).toEqual(expect.any(String));
		for (const name of ["", "  ", "a/b", "a\u0000b", "x".repeat(101), 5])
			expect((await ada.request("POST", "/api/folders", { name })).status).toBe(400);
	});

	it("are renamed and moved, but not into themselves", async () => {
		const [a, b] = [await folder("A"), await folder("B")];
		const inner = await folder("Inner", a);
		const change = (id: string, body: unknown) => ada.request("PATCH", `/api/folders/${id}`, body);
		expect(await (await change(inner, { name: "Renamed" })).json()).toEqual({
			id: inner,
			name: "Renamed",
			parent: a,
		});
		expect(await (await change(inner, { parent: b })).json()).toMatchObject({ parent: b });
		expect(await (await change(inner, { parent: null })).json()).toMatchObject({ parent: null });
		await change(b, { parent: a });
		for (const parent of [a, b])
			expect(await refused(change(a, { parent }))).toEqual([
				400,
				"A folder cannot be moved into itself",
			]);
		expect((await change(b, { name: "Renamed", parent: null })).status).toBe(409);
	});

	it("stop at a depth and a number", async () => {
		let parent: string | null = null;
		const chain: string[] = [];
		for (let level = 1; level <= FOLDER_DEPTH; level++) {
			parent = await folder(`Level ${level}`, parent);
			chain.push(parent);
		}
		const deeper = ada.request("POST", "/api/folders", { name: "Deeper", parent });
		expect(await refused(deeper)).toEqual([400, "Folders can be 10 deep at most"]);
		const pair = await folder("Pair");
		await folder("Inside", pair);
		const move = (to: string | undefined) =>
			ada.request("PATCH", `/api/folders/${pair}`, { parent: to });
		expect((await move(chain.at(-2))).status).toBe(400);
		expect((await move(chain.at(-3))).status).toBe(200);

		await api.sql`
			INSERT INTO folders (user_id, name)
			SELECT ${adaId}, 'f' || n FROM generate_series(1, ${FOLDER_LIMIT - FOLDER_DEPTH - 2}) n`;
		expect((await ada.request("POST", "/api/folders", { name: "One more" })).status).toBe(413);
	});

	it("are deleted with everything in them, and give the storage back", async () => {
		const outer = await folder("Outer");
		const inner = await folder("Inner", outer);
		await save("kept.txt");
		await save("one.txt", outer);
		await save("two.txt", inner);
		expect((await ada.request("DELETE", `/api/folders/${outer}`)).status).toBe(204);
		expect(await places()).toEqual({ "kept.txt": null });
		expect(await ada.json("GET", "/api/folders")).toEqual([]);
		expect((await ada.json("GET", "/api/me")).storage.used).toBe("kept.txt".length);
		const stored = [...api.files.objects.keys()].filter((key) => key.includes(adaId));
		expect(stored).toHaveLength(1);
	});

	it("stay when their files could not be deleted", async () => {
		const outer = await folder("Outer");
		await save("one.txt", outer);
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		const remove = api.files.delete;
		api.files.delete = async () => {
			throw new Error("The storage is down");
		};
		const failed = await ada.request("DELETE", `/api/folders/${outer}`);
		api.files.delete = remove;
		logged.mockRestore();
		expect(failed.status).toBe(500);
		expect(await places()).toEqual({ "one.txt": outer });
	});

	it("are one person's own", async () => {
		const grace = new Browser(api);
		await grace.signUp("Grace");
		const hers = await folder("Hers", null, grace);
		const gone = crypto.randomUUID();
		const file = await (await save("mine.txt")).json();
		for (const id of [hers, gone, "nonsense"]) {
			const path = `/api/folders/${id}`;
			expect((await ada.request("PATCH", path, { name: "Mine" })).status).toBe(404);
			expect((await ada.request("DELETE", path)).status).toBe(404);
			expect((await ada.request("POST", "/api/folders", { name: "X", parent: id })).status).toBe(
				404,
			);
			expect((await save("lost.txt", id)).status).toBe(404);
			expect((await ada.request("PATCH", `/api/files/${file.id}`, { folder: id })).status).toBe(
				404,
			);
		}
		expect(await places()).toEqual({ "mine.txt": null });
		expect([...api.files.objects.keys()].filter((key) => key.includes(adaId))).toHaveLength(1);
	});
});

describe("changing a file", () => {
	it("renames and moves it, and a new save of its contents leaves it there", async () => {
		const letters = await folder("Letters");
		const file = await (await save("draft.txt")).json();
		const change = (body: unknown) => ada.request("PATCH", `/api/files/${file.id}`, body);
		expect(await (await change({ name: " final.txt " })).json()).toEqual({
			...file,
			name: "final.txt",
		});
		expect(await (await change({ folder: letters })).json()).toMatchObject({ folder: letters });
		await ada.request("PUT", `/api/files/${file.id}`, new TextEncoder().encode("new"), {
			"X-File-Name": "final.txt",
			"Content-Type": "text/plain",
		});
		expect(await places()).toEqual({ "final.txt": letters });
		expect(await (await change({ folder: null })).json()).toMatchObject({ folder: null });
		for (const body of [{ name: "" }, { name: 5 }, { name: "x".repeat(256) }, { folder: 5 }])
			expect((await change(body)).status).toBe(400);
	});

	it("is only for the person's own files", async () => {
		const grace = new Browser(api);
		await grace.signUp("Grace");
		const hers = await (await save("hers.txt", undefined, grace)).json();
		for (const id of [hers.id, "nonsense"])
			expect((await ada.request("PATCH", `/api/files/${id}`, { name: "x" })).status).toBe(404);
	});
});

it("a download of all data has the files in their folders", async () => {
	const pictures = await folder("Pictures");
	const trips = await folder("con", pictures);
	await save("a.txt");
	await save("a.txt", pictures);
	await save("b.txt", trips);
	const response = await ada.request("GET", "/api/account/data");
	const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
	expect(
		Object.entries(files)
			.filter(([name]) => name !== "Account.json")
			.map(([name, data]) => [name, strFromU8(data)])
			.sort(),
	).toEqual([
		["Files/Pictures/_con/b.txt", "b.txt"],
		["Files/Pictures/a.txt", "a.txt"],
		["Files/a.txt", "a.txt"],
	]);
});
