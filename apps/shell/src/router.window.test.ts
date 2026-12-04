import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

const SITE = "https://openware.example";
let site: string | null = SITE;

/** What the window's program says about itself, as far as the router needs it. */
const said = () =>
	Response.json({
		app: "viewer",
		name: "Viewer",
		version: "0.1.0",
		site,
		channel: "stable",
		channels: ["stable"],
		updates: { supported: false, state: "idle", checked: false },
	});

/** The router of a page in the desktop window of the app `viewer`, first shown at `address`. */
async function routerAt(address: string, inWindow = true) {
	history.replaceState(null, "", address);
	vi.resetModules();
	const [{ router }, { program }] = await Promise.all([
		import("./router.ts"),
		import("./services/window-program.ts"),
	]);
	if (inWindow) await vi.waitFor(() => expect(program.loaded()).toBe(true));
	return router;
}

describe("the router in a desktop window", () => {
	let opened: MockInstance<typeof window.open>;
	beforeEach(() => {
		site = SITE;
		vi.stubGlobal(
			"openwareWindow",
			Object.freeze({ app: "viewer", version: "0.1.0", token: "t0" }),
		);
		vi.stubGlobal("fetch", vi.fn(said));
		vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
		opened = vi.spyOn(window, "open").mockReturnValue(null);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		history.replaceState(null, "", "/");
	});

	it("shows the window's app, whatever address the page was first given", async () => {
		for (const address of ["/", "/apps", "/t/other", "/account?tab=security"]) {
			const router = await routerAt(address);
			expect(location.pathname + location.search).toBe("/t/viewer");
			expect(router.route()).toEqual({ name: "workspace", id: "viewer" });
		}
		expect(opened).not.toHaveBeenCalled();
	});

	it("opens every other page of its website in the browser and stays on the app", async () => {
		const router = await routerAt("/t/viewer");
		const entries = history.length;
		for (const to of ["/", "/apps/viewer", "/t/other", "/account", "/files?tab=cloud"]) {
			router.navigate(to);
		}
		expect(opened.mock.calls.map(([address]) => address)).toEqual(
			["/", "/apps/viewer", "/t/other", "/account", "/files?tab=cloud"].map((to) => `${SITE}${to}`),
		);
		expect(location.pathname).toBe("/t/viewer");
		expect(router.route()).toEqual({ name: "workspace", id: "viewer" });
		expect(history.length).toBe(entries);
	});

	it("opens a page of another site in the browser as it is", async () => {
		const router = await routerAt("/t/viewer");
		router.navigate("https://example.com/t/viewer?x=1#top");
		expect(opened.mock.calls).toEqual([["https://example.com/t/viewer?x=1#top"]]);
		expect(location.pathname).toBe("/t/viewer");
	});

	it("opens nothing in a build that belongs to no website, and stays on the app", async () => {
		site = null;
		const router = await routerAt("/t/viewer");
		router.navigate("/account");
		expect(opened).not.toHaveBeenCalled();
		expect(location.pathname).toBe("/t/viewer");
		expect(router.route()).toEqual({ name: "workspace", id: "viewer" });
	});

	it("moves within its app as in a browser", async () => {
		const router = await routerAt("/t/viewer");
		router.navigate("/t/viewer?file=1");
		expect(router.param("file")).toBe("1");
		expect(opened).not.toHaveBeenCalled();
	});

	it("is not moved off its app by a page that redirects", async () => {
		const router = await routerAt("/t/viewer");
		router.replace("/apps/viewer");
		expect(location.pathname).toBe("/t/viewer");
		expect(router.route()).toEqual({ name: "workspace", id: "viewer" });
		expect(opened).not.toHaveBeenCalled();
	});

	it("returns to its app when the history leads elsewhere", async () => {
		const router = await routerAt("/t/viewer");
		history.pushState(null, "", "/apps");
		window.dispatchEvent(new PopStateEvent("popstate"));
		expect(location.pathname).toBe("/t/viewer");
		expect(router.route()).toEqual({ name: "workspace", id: "viewer" });
	});
});

it("a browser is not kept to an app by a mark that names none", async () => {
	vi.stubGlobal("openwareWindow", { app: "../account" });
	const opened = vi.spyOn(window, "open").mockReturnValue(null);
	vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
	const router = await routerAt("/apps", false);
	expect(location.pathname).toBe("/apps");
	router.navigate("/account");
	expect(router.route()).toEqual({ name: "account" });
	expect(opened).not.toHaveBeenCalled();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	history.replaceState(null, "", "/");
});
