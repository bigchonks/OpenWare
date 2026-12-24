import { afterEach, describe, expect, it, vi } from "vitest";

const ADA = { id: "u", displayName: "Ada", plan: "free" };
const CHALLENGE = "ab".repeat(32);
const STATE = "0123456789abcdef".repeat(2);
const LINK = `/account/app?challenge=${CHALLENGE}&port=49152&state=${STATE}&device=Ada%27s+PC`;
const WINDOW_LINK = `${LINK}&app=pdf-toolkit`;
const LOADS = { timeout: 20_000 };

/** A release with the one app PDF Toolkit, as the shell reads it. */
const RELEASE = {
	environment: "staging",
	tools_origin: "https://{tool}.tools.example",
	release: {
		id: "20261106T000000Z-00000000",
		environment: "staging",
		created_at: "2026-11-06T00:00:00Z",
		commit: "b".repeat(40),
		origin: "build",
		from: null,
		tools: [
			{
				id: "pdf-toolkit",
				name: "PDF Toolkit",
				description: "",
				project: "pdf",
				capabilities: [],
				telemetry_events: [],
				build: "a".repeat(32),
				commit: "c".repeat(40),
			},
		],
	},
};

/** The accounts service as far as the page asks it. */
function stubApi(start: { signedIn: boolean }) {
	const service = {
		signedIn: start.signedIn,
		/** What the next approval answers, in place of a code. */
		refusal: null as Response | null,
		sent: [] as unknown[],
	};
	const methods = { email: true, google: false };
	const routes: Record<string, (body: unknown) => Response> = {
		"GET /api/me": () =>
			Response.json(
				service.signedIn
					? { user: ADA, methods, storage: { used: 1, limit: 2 } }
					: { user: null, methods },
			),
		"POST /api/auth/password/login": () => {
			service.signedIn = true;
			return Response.json({ user: ADA });
		},
		"POST /api/auth/logout": () => {
			service.signedIn = false;
			return new Response(null, { status: 204 });
		},
		"undefined /releases/current.json": () => Response.json(RELEASE),
		"POST /api/auth/app/approve": (body) => {
			service.sent.push(body);
			const refusal = service.refusal;
			service.refusal = null;
			return refusal ?? Response.json({ code: "one time/code" });
		},
	};
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init: RequestInit) => {
			const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
			return routes[`${init.method} ${url}`]?.(body) ?? new Response("", { status: 404 });
		}),
	);
	return service;
}

describe("signing the Openware app in", () => {
	let root: HTMLElement;
	let cleanUp = () => {};

	/** The page at `address`, with what it would send the browser to collected instead. */
	async function mount(address: string) {
		history.replaceState(null, "", address);
		vi.resetModules();
		const [{ render }, pages, { appSignIn }, { releases }] = await Promise.all([
			import("solid-js/web"),
			import("./app-sign-in-page.tsx"),
			import("../../services/app-sign-in.ts"),
			import("../../releases.ts"),
		]);
		await releases.load();
		const left: string[] = [];
		appSignIn.leave = (to) => {
			left.push(to);
		};
		root = document.createElement("div");
		document.body.append(root);
		cleanUp = render(() => <pages.AppSignInPage />, root);
		return { left, ...pages, render };
	}
	afterEach(() => {
		cleanUp();
		document.body.replaceChildren();
		history.replaceState(null, "", "/");
		vi.unstubAllGlobals();
	});

	const buttons = (label: string) =>
		[...root.querySelectorAll("button")].filter((candidate) =>
			candidate.textContent?.startsWith(label),
		);
	const shown = async (label: string) => {
		await vi.waitFor(() => expect(buttons(label)).not.toHaveLength(0));
		return buttons(label)[0] as HTMLButtonElement;
	};
	const press = (button: HTMLButtonElement) => {
		button.focus();
		button.click();
	};
	const heading = () => root.querySelector("h1")?.textContent;
	const alert = () => root.querySelector('[role="alert"]')?.textContent;
	const approvals = () =>
		vi.mocked(fetch).mock.calls.filter(([url]) => String(url) === "/api/auth/app/approve").length;

	it.each([
		["no parameters", "/account/app"],
		["a port that is not the app's", LINK.replace("port=49152", "port=80")],
		["a challenge that is not the app's", LINK.replace(CHALLENGE, "nothex")],
		["no device", LINK.replace("&device=Ada%27s+PC", "")],
	])("leads nowhere from a link with %s", LOADS, async (_what, address) => {
		stubApi({ signedIn: true });
		const { left } = await mount(address);
		expect(heading()).toBe("This sign-in link is not valid");
		expect(root.querySelector(".lead")?.textContent).toBe("Start again from the Openware app.");
		expect(root.querySelector("a")?.getAttribute("href")).toBe("/account");
		expect(root.querySelectorAll("button")).toHaveLength(0);
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(left).toEqual([]);
		expect(approvals()).toBe(0);
	});

	it("signs the user in first, then asks about the app", LOADS, async () => {
		stubApi({ signedIn: false });
		const { left } = await mount(LINK);
		expect(heading()).toBe("Sign in to the Openware app");
		await shown("Forgot password?");
		expect(root.querySelector(".lead")?.textContent).toContain("The Openware app on Ada's PC");
		expect(buttons("Continue")).toHaveLength(0);

		for (const [id, value] of [
			["sign-in-email", "ada@example.com"],
			["sign-in-password", "correct horse battery"],
		]) {
			const field = root.querySelector<HTMLInputElement>(`#${id}`) as HTMLInputElement;
			field.value = value as string;
			field.dispatchEvent(new InputEvent("input", { bubbles: true }));
		}
		press(await shown("Sign in"));
		await shown("Continue");
		expect(root.querySelector(".app-consent__text")?.textContent).toBe(
			"The Openware app on Ada's PC will be signed in as Ada.",
		);
		expect((root.querySelector(".lead") as HTMLElement).hidden).toBe(true);
		// The panel went with the pressed button, so the page heading takes focus.
		await vi.waitFor(() => expect(document.activeElement).toBe(root.querySelector("h1")));
		expect(left).toEqual([]);
		expect(approvals()).toBe(0);
	});

	it("hands the code to the app's listener on Continue", LOADS, async () => {
		const service = stubApi({ signedIn: true });
		const { left } = await mount(LINK);
		const go = await shown("Continue");
		press(go);
		go.click();
		await vi.waitFor(() => expect(left).toHaveLength(1));
		expect(service.sent).toEqual([{ challenge: CHALLENGE, device: "Ada's PC" }]);
		expect(left[0]).toBe(`http://127.0.0.1:49152/?code=one+time%2Fcode&state=${STATE}`);
		expect(root.querySelector(".loading")?.textContent).toBe("Returning to the Openware app...");
		expect(buttons("Continue")).toHaveLength(0);
	});

	it("tells the app's listener about Cancel and approves nothing", LOADS, async () => {
		stubApi({ signedIn: true });
		const { left } = await mount(LINK);
		press(await shown("Cancel"));
		expect(left).toEqual([`http://127.0.0.1:49152/?error=cancelled&state=${STATE}`]);
		expect(approvals()).toBe(0);
	});

	it("shows why an approval failed and stays, so it can be tried again", LOADS, async () => {
		const service = stubApi({ signedIn: true });
		service.refusal = Response.json(
			{ error: { code: "RATE_LIMITED", message: "Too many requests. Try again in a minute" } },
			{ status: 429 },
		);
		const { left } = await mount(LINK);
		const go = await shown("Continue");
		press(go);
		await vi.waitFor(() => expect(alert()).toBe("Too many requests. Try again in a minute"));
		expect(left).toEqual([]);
		expect(go.getAttribute("aria-disabled")).toBe("false");
		expect(go.getAttribute("aria-describedby")).toBe("app-consent-error");
		expect(document.activeElement).toBe(go);

		press(go);
		await vi.waitFor(() => expect(left).toHaveLength(1));
		expect(root.querySelector('[role="alert"]')).toBeNull();
	});

	it("asks to sign in again when the session ended before Continue", LOADS, async () => {
		const service = stubApi({ signedIn: true });
		service.refusal = Response.json(
			{ error: { code: "SIGNED_OUT", message: "Sign in first" } },
			{ status: 401 },
		);
		const { left } = await mount(LINK);
		press(await shown("Continue"));
		await shown("Forgot password?");
		expect(buttons("Continue")).toHaveLength(0);
		expect(left).toEqual([]);
	});

	it("lets another account be used", LOADS, async () => {
		const service = stubApi({ signedIn: true });
		const { left } = await mount(LINK);
		press(await shown("Use another account"));
		await shown("Forgot password?");
		expect(service.signedIn).toBe(false);
		expect(left).toEqual([]);
	});

	it("names the app whose desktop window asks, and approves for that app", LOADS, async () => {
		const service = stubApi({ signedIn: true });
		const { left } = await mount(WINDOW_LINK);
		expect(heading()).toBe("Sign in to PDF Toolkit");
		const go = await shown("Continue");
		expect(root.querySelector(".app-consent__text")?.textContent).toBe(
			"PDF Toolkit on Ada's PC will be signed in as Ada.",
		);
		expect(root.querySelector(".app-consent__note")?.textContent).toBe(
			"Continue only if you started this from PDF Toolkit on this computer.",
		);
		press(go);
		await vi.waitFor(() => expect(left).toHaveLength(1));
		expect(service.sent).toEqual([
			{ challenge: CHALLENGE, device: "Ada's PC", app: "pdf-toolkit" },
		]);
		expect(left[0]).toBe(`http://127.0.0.1:49152/?code=one+time%2Fcode&state=${STATE}`);
		expect(root.querySelector(".loading")?.textContent).toBe("Returning to PDF Toolkit...");
	});

	it("signs the user in first for a desktop window too", LOADS, async () => {
		stubApi({ signedIn: false });
		await mount(WINDOW_LINK);
		await shown("Forgot password?");
		expect(root.querySelector(".lead")?.textContent).toContain(
			"PDF Toolkit on Ada's PC is signed in after that.",
		);
	});

	it("names no app the release does not have", LOADS, async () => {
		stubApi({ signedIn: true });
		await mount(WINDOW_LINK.replace("pdf-toolkit", "gone"));
		expect(heading()).toBe("Sign in to an Openware desktop app");
		await shown("Continue");
		expect(root.querySelector(".app-consent__text")?.textContent).toBe(
			"An Openware desktop app on Ada's PC will be signed in as Ada.",
		);
	});

	it.each([
		[
			"an app that is no id",
			WINDOW_LINK.replace("pdf-toolkit", "PDF%20Toolkit"),
			"the Openware app",
		],
		["no port", WINDOW_LINK.replace("port=49152&", ""), "PDF Toolkit"],
	])("leads nowhere from a window's link with %s", LOADS, async (_what, address, from) => {
		stubApi({ signedIn: true });
		const { left } = await mount(address);
		expect(heading()).toBe("This sign-in link is not valid");
		expect(root.querySelector(".lead")?.textContent).toBe(`Start again from ${from}.`);
		expect(root.querySelectorAll("button")).toHaveLength(0);
		expect(left).toEqual([]);
		expect(approvals()).toBe(0);
	});

	it.each([
		["return", "", "Go back to the app"],
		["return", "?app=pdf-toolkit", "Go back to the app"],
		["failed", "?app=pdf-toolkit", "PDF Toolkit could not be signed in"],
		["cancelled", "?app=pdf-toolkit", "Sign-in was cancelled"],
	] as const)("shows how a window's sign-in ended: %s%s", LOADS, async (outcome, query, title) => {
		stubApi({ signedIn: true });
		const { AppSignInEndPage, render } = await mount(`/account/app/${outcome}${query}`);
		cleanUp();
		root.replaceChildren();
		cleanUp = render(() => <AppSignInEndPage outcome={outcome} />, root);
		expect(heading()).toBe(title);
		const text = root.querySelector(".lead")?.textContent;
		if (outcome === "return")
			expect(text).toBe("Return to the app's window to finish signing in. You can close this tab.");
		if (outcome === "failed") expect(text).toBe("Start again from PDF Toolkit.");
		expect(root.querySelector("a")?.getAttribute("href")).toBe("/account");
	});

	it.each([
		["done", "The Openware app is signed in", "You can close this tab."],
		["cancelled", "Sign-in was cancelled", "Nothing changed."],
		["failed", "The Openware app could not be signed in", "Start again from the Openware app."],
	] as const)("shows how a sign-in ended: %s", LOADS, async (outcome, title, text) => {
		stubApi({ signedIn: true });
		const { AppSignInEndPage, render } = await mount("/account/app/done");
		cleanUp();
		root.replaceChildren();
		cleanUp = render(() => <AppSignInEndPage outcome={outcome} />, root);
		expect(heading()).toBe(title);
		expect(root.querySelector(".lead")?.textContent).toBe(text);
		expect(root.querySelector("a")?.getAttribute("href")).toBe("/account");
		expect(root.querySelectorAll("button")).toHaveLength(0);
	});
});
