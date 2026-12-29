import { render } from "solid-js/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { account } from "../../services/account.ts";
import type { StoredFile } from "../../services/cloud.ts";
import { openFilesFor, saveFileFor } from "../../services/files.ts";
import { modalState } from "../../services/modal.ts";
import { toastState } from "../../services/toasts.ts";
import { ModalHost } from "../modal-host.tsx";

const ADA = { id: "u", displayName: "Ada", plan: "free" };
const MB = 1024 * 1024;

let signedIn = true;
let files: StoredFile[] = [];
let folders: { id: string; name: string; parent: string | null }[] = [];
let requests: { route: string; name: string | null; folder: string | null }[] = [];
let app = 0;

const file = (id: string, name: string, folder: string | null = null): StoredFile => ({
	id,
	name,
	type: "text/plain",
	size: 4,
	modifiedAt: 1,
	folder,
});

/** The accounts service, as far as the dialogs ask it. */
async function service(url: string, init: RequestInit = {}): Promise<Response> {
	const route = `${init.method ?? "GET"} ${url}`;
	const headers = new Headers(init.headers);
	if (url === "/api/me")
		return Response.json({
			user: signedIn ? ADA : null,
			storage: { used: 1000 * MB, limit: 1024 * MB },
		});
	if (route === "GET /api/files") return Response.json(files);
	if (route === "GET /api/folders") return Response.json(folders);
	const name = headers.get("X-File-Name");
	requests.push({ route, name, folder: headers.get("X-File-Folder") });
	if (route === "POST /api/folders") {
		const made = { id: "made", ...JSON.parse(String(init.body)) };
		folders = [...folders, made];
		return Response.json(made, { status: 201 });
	}
	if (route.startsWith("GET /api/files/"))
		return new Response("text", { headers: { "X-File-Name": "x", "X-File-Type": "text/plain" } });
	return Response.json({ id: "saved" }, { status: 201 });
}

describe("opening and saving files", () => {
	let dispose = () => {};
	let picked: ReturnType<typeof vi.spyOn>;
	let downloaded: ReturnType<typeof vi.spyOn>;
	/** An app of its own for each test: files one app saves together go to the same place. */
	const viewer = () => ({ id: `viewer-${app}`, name: "Viewer", project: "viewer" });

	async function start(as: "signed-in" | "signed-out") {
		signedIn = as === "signed-in";
		await account.refresh();
	}

	beforeEach(() => {
		app += 1;
		[files, folders, requests] = [[], [], []];
		localStorage.clear();
		vi.stubGlobal("fetch", vi.fn(service));
		URL.createObjectURL = () => "blob:x";
		URL.revokeObjectURL = () => {};
		picked = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (
			this: HTMLInputElement,
		) {
			const chosen = [new File(["mine"], "mine.txt", { type: "text/plain" })];
			Object.defineProperty(this, "files", { value: chosen });
			this.dispatchEvent(new Event("change"));
		});
		downloaded = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
		Object.assign(HTMLDialogElement.prototype, {
			showModal(this: HTMLDialogElement) {
				this.open = true;
			},
			close(this: HTMLDialogElement) {
				this.open = false;
			},
		});
		const root = document.createElement("div");
		document.body.append(root);
		dispose = render(() => <ModalHost />, root);
	});
	afterEach(() => {
		while (modalState.current() !== undefined) modalState.cancel();
		dispose();
		document.body.replaceChildren();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	const button = (label: string) =>
		[...document.querySelectorAll("button")].find(
			(candidate) => candidate.textContent?.trim() === label,
		);
	const press = (label: string) =>
		vi.waitFor(() => {
			const found = button(label);
			expect(found?.disabled).toBe(false);
			found?.click();
		});
	const said = () => toastState.toasts().at(-1)?.message;
	const report = (size = 4) => ({ name: "report.txt", data: new Uint8Array(size) });

	it("signed out, ask nothing: the picker opens and the file downloads", async () => {
		await start("signed-out");
		const opened = await openFilesFor(viewer(), {});
		expect(opened.map(({ name }) => name)).toEqual(["mine.txt"]);
		expect(picked).toHaveBeenCalledOnce();
		expect(await saveFileFor(viewer(), report())).toBe(true);
		expect(downloaded).toHaveBeenCalledOnce();
		expect(said()).toBe("Saved report.txt");
		expect(requests).toEqual([]);
	});

	it("open a cloud file from a folder, listing only what the app takes", async () => {
		await start("signed-in");
		folders = [{ id: "f", name: "Letters", parent: null }];
		files = [file("1", "a.txt", "f"), { ...file("2", "b.png"), type: "image/png" }];
		const opening = openFilesFor(viewer(), { accept: [".txt"] });
		await press("Letters");
		expect(button("b.png")).toBeUndefined();
		await press("a.txt");
		const [opened] = await opening;
		expect(opened?.name).toBe("a.txt");
		expect(new TextDecoder().decode(opened?.data)).toBe("text");
	});

	it("open several cloud files at once, or files from this device", async () => {
		await start("signed-in");
		files = [file("1", "a.txt"), file("2", "b.txt"), file("3", "c.txt")];
		const several = openFilesFor(viewer(), { multiple: true });
		await press("a.txt");
		await press("c.txt");
		await press("b.txt");
		await press("b.txt");
		expect(button("a.txt")?.getAttribute("aria-pressed")).toBe("true");
		await press("Open 2 files");
		expect((await several).map(({ name }) => name)).toEqual(["a.txt", "c.txt"]);

		const own = openFilesFor(viewer(), {});
		await press("From this device");
		expect((await own).map(({ name }) => name)).toEqual(["mine.txt"]);
		const none = openFilesFor(viewer(), {});
		await press("Cancel");
		expect(await none).toEqual([]);
	});

	it("save to a new folder of the cloud, and the next file beside it without asking", async () => {
		await start("signed-in");
		const saving = saveFileFor(viewer(), report());
		await press("New folder");
		const name = document.querySelector<HTMLInputElement>(".new-folder input");
		if (name !== null) name.value = "Reports";
		name?.dispatchEvent(new InputEvent("input", { bubbles: true }));
		await press("Add");
		await vi.waitFor(() =>
			expect(document.querySelector(".folder-trail [aria-current]")?.textContent).toBe("Reports"),
		);
		await press("Save");
		expect(await saving).toBe(true);
		expect(said()).toBe("Saved report.txt to your cloud files");
		files = [file("1", "report.txt", "made")];
		expect(await saveFileFor(viewer(), report())).toBe(true);
		expect(requests.slice(1)).toEqual([
			{ route: "POST /api/files", name: "report.txt", folder: "made" },
			{ route: "POST /api/files", name: "report%20(2).txt", folder: "made" },
		]);
		expect(downloaded).not.toHaveBeenCalled();
	});

	it("say that a file with the name is replaced, and keep the file's extension", async () => {
		await start("signed-in");
		files = [file("old", "Report.txt")];
		const saving = saveFileFor(viewer(), report());
		await vi.waitFor(() => expect(button("Replace")).toBeDefined());
		const name = document.querySelector<HTMLInputElement>("#save-name");
		const type = (text: string) => {
			if (name !== null) name.value = text;
			name?.dispatchEvent(new InputEvent("input", { bubbles: true }));
		};
		type("other");
		await vi.waitFor(() => expect(button("Save")).toBeDefined());
		type("report");
		await press("Replace");
		expect(await saving).toBe(true);
		expect(requests).toEqual([{ route: "PUT /api/files/old", name: "report.txt", folder: null }]);
	});

	it("save to this device and start there the next time", async () => {
		await start("signed-in");
		const device = () =>
			[...document.querySelectorAll<HTMLInputElement>("input[type=radio]")].at(-1);
		const first = saveFileFor(viewer(), report());
		await vi.waitFor(() => expect(device()).toBeDefined());
		device()?.click();
		await press("Save");
		expect(await first).toBe(true);
		expect(downloaded).toHaveBeenCalledOnce();
		app += 1;
		const second = saveFileFor(viewer(), report());
		await vi.waitFor(() => expect(device()?.checked).toBe(true));
		await press("Cancel");
		expect(await second).toBe(false);
		expect(requests).toEqual([]);
	});

	it("keep a file that does not fit on this device, and say why", async () => {
		await start("signed-in");
		const saving = saveFileFor(viewer(), report(30 * MB));
		await vi.waitFor(() =>
			expect(document.querySelector("dialog")?.textContent).toContain(
				"The file is 30 MB, and your cloud storage has 24 MB left.",
			),
		);
		expect(document.querySelector<HTMLInputElement>("input[type=radio]")?.disabled).toBe(true);
		await press("Cancel");
		await saving;
	});

	it("say so when the cloud did not take a file", async () => {
		await start("signed-in");
		const saving = saveFileFor(viewer(), report());
		await vi.waitFor(() => expect(button("Save")?.disabled).toBe(false));
		vi.stubGlobal("fetch", async () =>
			Response.json({ error: { code: "INTERNAL", message: "x" } }, { status: 500 }),
		);
		button("Save")?.click();
		expect(await saving).toBe(false);
		expect(said()).toBe("Could not save report.txt. Cloud storage is not available");
	});
});
