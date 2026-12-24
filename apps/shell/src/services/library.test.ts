import { afterEach, describe, expect, it, vi } from "vitest";
import { onComputer, readLibrary } from "./library.ts";

const APP = {
	id: "press",
	name: "Press",
	standing: "browser",
	installed: null,
	version: "0.0.46",
	size: 34_000_000,
	installable: true,
	busy: null,
	problem: null,
	notice: null,
	running: false,
	assistant: false,
};
const BUSY = { kind: "installing", received: 0, total: 40 };
const LIBRARY = {
	apps: [APP],
	account: null,
	loading: false,
	problem: null,
	checked: 1,
	shortcuts: true,
};

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
});

describe("what the program says of the apps", () => {
	it("is read when it is a list, without the apps nobody can place", () => {
		expect(readLibrary(LIBRARY)).toEqual(LIBRARY);
		const odd = { apps: [{ id: "x" }, null, { ...APP, standing: "lost" }, APP] };
		expect(readLibrary(odd)?.apps).toEqual([APP]);
		for (const wrong of [null, "apps", {}, { apps: {} }]) expect(readLibrary(wrong)).toBeNull();
	});

	it("tells an app on the computer from one that is not", () => {
		const [app] = readLibrary(LIBRARY)?.apps ?? [];
		if (app === undefined) throw new Error("no app");
		expect(onComputer(app)).toBe(false);
		for (const standing of ["installed", "update", "withdrawn"] as const)
			expect(onComputer({ ...app, standing })).toBe(true);
	});
});

/** The page in the Openware app, whose program answers with `library`. */
async function inApp(library: (path: string) => unknown) {
	const asked: string[] = [];
	vi.stubGlobal("openwareWindow", { app: "openware", version: "0.5.1", token: "t0" });
	vi.stubGlobal(
		"fetch",
		vi.fn(async (path: string, init: RequestInit = {}) => {
			const token = new Headers(init.headers).get("X-Openware-Window");
			if (path.startsWith("/window/")) {
				if (token !== "t0") return new Response("{}", { status: 403 });
				asked.push(`${init.method} ${path} ${init.body ?? ""}`.trim());
				if (path.startsWith("/window/library")) return Response.json(await library(path));
				return new Response("{}", { status: 404 });
			}
			asked.push(path);
			return Response.json({ environment: "staging", tools_origin: "", release: null });
		}),
	);
	vi.resetModules();
	return { asked, ...(await import("./library.ts")) };
}

describe("the library in the Openware app", () => {
	it("installs an app, and reads the release again when the program names other apps", async () => {
		let apps: Record<string, unknown>[] = [APP];
		const { asked, library } = await inApp(() => ({ ...LIBRARY, apps }));
		await vi.waitFor(() => expect(library.find("press")?.installable).toBe(true));
		await vi.waitFor(() => expect(asked).toContain("/releases/current.json"));

		apps = [{ ...APP, busy: { kind: "installing", received: 10, total: 40 } }];
		await library.install("press");
		expect(asked).toContain('POST /window/library/install {"id":"press"}');
		expect(library.find("press")?.busy).toEqual({ kind: "installing", received: 10, total: 40 });

		const reads = () => asked.filter((path) => path === "/releases/current.json").length;
		const before = reads();
		apps = [
			{ ...APP, standing: "installed", installed: "0.0.46" },
			{ ...APP, id: "slides" },
		];
		window.dispatchEvent(new Event("openware-window-state"));
		await vi.waitFor(() => expect(library.find("press")?.standing).toBe("installed"));
		await vi.waitFor(() => expect(reads()).toBeGreaterThan(before));
	});

	it("asks who is signed in again when an app signed the person out", async () => {
		let account: string | null = "u";
		const { asked, library } = await inApp(() => ({ ...LIBRARY, account }));
		await vi.waitFor(() => expect(library.state()?.account).toBe("u"));
		const checks = () => asked.filter((path) => path === "/api/me").length;
		await vi.waitFor(() => expect(checks()).toBeGreaterThan(0));
		const before = checks();
		account = null;
		window.dispatchEvent(new Event("openware-window-state"));
		await vi.waitFor(() => expect(checks()).toBeGreaterThan(before));
	});

	it("has what the program answered once an install was asked for, whatever else is asked", async () => {
		let hold = false;
		const { library } = await inApp((path) => {
			if (path !== "/window/library") return { ...LIBRARY, apps: [{ ...APP, busy: BUSY }] };
			return hold ? new Promise(() => {}) : LIBRARY;
		});
		await vi.waitFor(() => expect(library.find("press")?.busy).toBeNull());
		hold = true;
		const asking = library.install("press");
		// The program says that something changed before its answer is there.
		window.dispatchEvent(new Event("openware-window-state"));
		await asking;
		expect(library.find("press")?.busy).toEqual(BUSY);
	});

	it("updates every app that has an update and is not busy", async () => {
		const outdated = { ...APP, standing: "update", installed: "0.0.45" };
		const { asked, library } = await inApp(() => ({
			...LIBRARY,
			apps: [
				outdated,
				{ ...outdated, id: "slides", busy: { kind: "installing", received: 0, total: 1 } },
				{ ...APP, id: "example" },
			],
		}));
		await vi.waitFor(() => expect(library.outdated()).toHaveLength(2));
		library.updateAll();
		const installs = () => asked.filter((request) => request.includes("/library/install"));
		await vi.waitFor(() =>
			expect(installs()).toEqual(['POST /window/library/install {"id":"press"}']),
		);
	});

	it("is empty in a browser, which is asked for nothing", async () => {
		const fetched = vi.fn();
		vi.stubGlobal("fetch", fetched);
		vi.resetModules();
		const { library } = await import("./library.ts");
		expect(library.state()).toBeNull();
		expect(library.find("press")).toBeUndefined();
		expect(fetched).not.toHaveBeenCalled();
	});
});
