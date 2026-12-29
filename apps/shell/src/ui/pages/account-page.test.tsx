import { afterEach, describe, expect, it, vi } from "vitest";

const ADA = { id: "u", displayName: "Ada", plan: "free" };
const CREDITS = { limit: 3000, left: 1234, renewsAt: Date.parse("2027-01-24T00:00:00Z") };
const appSession = (device: string) => ({
	id: `s-${device}`,
	device,
	createdAt: "2026-11-20T10:00:00.000Z",
});
/** The accounts service as far as the page asks it: who is signed in, and the steps that change that. */
function stubApi(start: {
	signedIn: boolean;
	/** The computers the Openware app is signed in on. */
	devices?: string[];
	hasPassword?: boolean;
}) {
	const service = {
		signedIn: start.signedIn,
		appSessions: (start.devices ?? []).map(appSession),
		appSessionsFail: false,
	};
	const done = () => new Response(null, { status: 204 });
	const methods = { email: true, google: true };
	const routes: Record<string, () => Response> = {
		"GET /api/me": () =>
			Response.json(
				service.signedIn
					? {
							user: ADA,
							methods,
							storage: { used: 1, limit: 2 },
							credits: CREDITS,
							email: "ada@x.io",
							hasPassword: start.hasPassword ?? false,
						}
					: { user: null, methods },
			),
		"GET /api/app-sessions": () =>
			service.appSessionsFail
				? new Response("", { status: 500 })
				: Response.json({ sessions: service.appSessions }),
		"POST /api/auth/logout": () => {
			service.signedIn = false;
			return done();
		},
	};
	const deleteAccount = (body: string) => {
		if (body !== JSON.stringify(start.hasPassword ? { password: "right" } : { email: "ada@x.io" }))
			return Response.json(
				{ error: { code: "VERIFICATION_FAILED", message: "Wrong email address or password" } },
				{ status: 400 },
			);
		service.signedIn = false;
		return done();
	};
	const remove = (url: string) => {
		const id = decodeURIComponent(url.split("/").at(-1) ?? "");
		service.appSessions = service.appSessions.filter((session) => session.id !== id);
		return done();
	};
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init: RequestInit) => {
			if (url === "/api/account") return deleteAccount(String(init.body));
			if (init.method === "DELETE") return remove(url);
			return routes[`${init.method} ${url}`]?.() ?? new Response("", { status: 404 });
		}),
	);
	return service;
}

/** How many times the page has made a request, named as the routes above are. */
const requests = (route: string) =>
	vi.mocked(fetch).mock.calls.filter(([url, init]) => `${init?.method} ${String(url)}` === route)
		.length;

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
// Each test loads the page afresh, because the account state lives for the whole page. That can
// take seconds while `pnpm check` runs every package's tests at once.
const LOADS = { timeout: 20_000 };

describe("account page", () => {
	let root: HTMLElement;
	let cleanUp = () => {};

	async function mount() {
		vi.resetModules();
		const [{ render }, { AccountPage }, { toastState }] = await Promise.all([
			import("solid-js/web"),
			import("./account-page.tsx"),
			import("../../services/toasts.ts"),
		]);
		root = document.createElement("div");
		document.body.append(root);
		cleanUp = render(() => <AccountPage />, root);
		return { toastState };
	}
	afterEach(() => {
		cleanUp();
		document.body.replaceChildren();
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
	/** Presses a button the way a keyboard does: it has focus when it acts. */
	const press = (button: HTMLButtonElement) => {
		button.focus();
		button.click();
	};
	it("leaves focus alone when the first account check answers", LOADS, async () => {
		stubApi({ signedIn: false });
		await mount();
		await shown("Forgot password?");
		await nextFrame();
		expect(document.activeElement).toBe(document.body);
	});

	it(
		"moves focus to the page heading when signing out removes the pressed button",
		LOADS,
		async () => {
			stubApi({ signedIn: true });
			await mount();
			press(await shown("Sign out"));
			await shown("Forgot password?");
			await vi.waitFor(() => expect(document.activeElement).toBe(root.querySelector("h1")));
		},
	);

	it("shows the credits left and when new ones come", LOADS, async () => {
		stubApi({ signedIn: true });
		await mount();
		await shown("Sign out");
		const card = root.querySelector('[aria-labelledby="credits-heading"]');
		expect(card?.textContent).toContain("1,234 of 3,000 left this month");
		expect(card?.textContent).toMatch(/New credits on (24 January|January 24)/);
		const meter = card?.querySelector("progress");
		expect([meter?.value, meter?.max]).toEqual([1234, 3000]);
	});

	const field = () => root.querySelector<HTMLInputElement>("#delete-account-field");
	const type = (text: string) => {
		const input = field() as HTMLInputElement;
		input.value = text;
		input.dispatchEvent(new InputEvent("input", { bubbles: true }));
	};

	it("offers a download of everything the account holds", LOADS, async () => {
		stubApi({ signedIn: true });
		await mount();
		await shown("Sign out");
		const link = root.querySelector<HTMLAnchorElement>('a[href="/api/account/data"]');
		expect(link?.hasAttribute("download")).toBe(true);
	});

	it("deletes the account only with its password", LOADS, async () => {
		const service = stubApi({ signedIn: true, hasPassword: true });
		const { toastState } = await mount();
		press(await shown("Delete"));
		await vi.waitFor(() => expect(document.activeElement).toBe(field()));
		expect((await shown("Delete my account")).disabled).toBe(true);
		type("wrong");
		press(await shown("Delete my account"));
		await vi.waitFor(() =>
			expect(root.querySelector("#delete-account-error")?.textContent).toContain("Wrong"),
		);
		expect(service.signedIn).toBe(true);
		type("right");
		press(await shown("Delete my account"));
		await shown("Forgot password?");
		expect(toastState.toasts().at(-1)?.message).toBe("Your account was deleted");
	});

	it("deletes an account without a password by its address, and can be left", LOADS, async () => {
		const service = stubApi({ signedIn: true });
		await mount();
		press(await shown("Delete"));
		await vi.waitFor(() => expect(document.activeElement).toBe(field()));
		press(await shown("Cancel"));
		await vi.waitFor(() => expect(document.activeElement?.id).toBe("delete-account"));
		expect(field()).toBeNull();
		press(await shown("Delete"));
		await vi.waitFor(() => expect(field()).not.toBeNull());
		type("ada@x.io");
		press(await shown("Delete my account"));
		await shown("Forgot password?");
		expect(service.signedIn).toBe(false);
	});

	const appCard = () => root.querySelector('[aria-labelledby="openware-app-heading"]');
	const appRows = () => [...(appCard()?.querySelectorAll<HTMLElement>(".key-row") ?? [])];
	const appSignOut = (row: number) =>
		appRows()[row]?.querySelector<HTMLButtonElement>(".app-row__sign-out") as HTMLButtonElement;

	it("lists where the Openware app is signed in and signs a computer out", LOADS, async () => {
		const service = stubApi({ signedIn: true, devices: ["Desk", "Laptop"] });
		const { toastState } = await mount();
		await vi.waitFor(() => expect(appRows()).toHaveLength(2));
		expect(appRows().map((row) => row.querySelector(".key-row__name")?.textContent)).toEqual([
			"Desk",
			"Laptop",
		]);
		const day = new Date("2026-11-20T10:00:00.000Z").toLocaleDateString(undefined, {
			dateStyle: "medium",
		});
		expect(appRows()[0]?.querySelector(".key-row__meta")?.textContent).toBe(`Signed in ${day}`);
		expect(appSignOut(0).textContent).toBe("Sign out the Openware app on Desk");

		press(appSignOut(0));
		await vi.waitFor(() => expect(appRows()).toHaveLength(1));
		expect(requests("DELETE /api/app-sessions/s-Desk")).toBe(1);
		expect(service.appSessions.map((session) => session.device)).toEqual(["Laptop"]);
		expect(toastState.toasts().at(-1)?.message).toBe("The Openware app on Desk was signed out");
		// The row went with its button, so the next row's button takes focus.
		await vi.waitFor(() => expect(document.activeElement).toBe(appSignOut(0)));

		press(appSignOut(0));
		await vi.waitFor(() => expect(appRows()).toHaveLength(0));
		expect(appCard()?.querySelector("p")?.textContent).toBe(
			"The Openware app is not signed in on any computer.",
		);
		await vi.waitFor(() => expect(document.activeElement?.id).toBe("openware-app-heading"));
	});

	it("says only that the Openware app is signed in nowhere when it is not", LOADS, async () => {
		stubApi({ signedIn: true });
		await mount();
		await vi.waitFor(() =>
			expect(appCard()?.querySelector("p")?.textContent).toBe(
				"The Openware app is not signed in on any computer.",
			),
		);
		expect(appCard()?.querySelectorAll("p, ul, button")).toHaveLength(1);
		expect(requests("GET /api/app-sessions")).toBe(1);
	});

	it("keeps a computer listed when signing it out fails", LOADS, async () => {
		stubApi({ signedIn: true, devices: ["Desk"] });
		await mount();
		await vi.waitFor(() => expect(appRows()).toHaveLength(1));
		vi.mocked(fetch).mockImplementationOnce(async () =>
			Response.json(
				{ error: { code: "INTERNAL", message: "Something went wrong" } },
				{ status: 500 },
			),
		);
		press(appSignOut(0));
		await vi.waitFor(() =>
			expect(root.querySelector('[role="alert"]')?.textContent).toBe("Something went wrong"),
		);
		expect(appRows()).toHaveLength(1);
		expect(document.activeElement).toBe(appSignOut(0));
	});

	it(
		"offers to load the Openware app's computers again when they could not be loaded",
		LOADS,
		async () => {
			const service = stubApi({ signedIn: true, devices: ["Desk"] });
			service.appSessionsFail = true;
			await mount();
			await vi.waitFor(() =>
				expect(appCard()?.querySelector('[role="alert"]')?.textContent).toBe(
					"Where the Openware app is signed in could not be loaded.",
				),
			);
			service.appSessionsFail = false;
			press(await shown("Try again"));
			await vi.waitFor(() => expect(appRows()).toHaveLength(1));
			expect(appCard()?.querySelector('[role="alert"]')).toBeNull();
		},
	);
});
