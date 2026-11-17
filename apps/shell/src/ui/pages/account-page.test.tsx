import { afterEach, describe, expect, it, vi } from "vitest";

const passkeyPrompt = vi.hoisted(() => ({
	authenticate: vi.fn(async (): Promise<unknown> => ({})),
}));
vi.mock("@simplewebauthn/browser", () => ({
	startRegistration: async () => ({}),
	startAuthentication: passkeyPrompt.authenticate,
}));

const ADA = { id: "u", displayName: "Ada", plan: "free" };
const CODES = ["aaaa-bbbb", "cccc-dddd"];
const key = (id: string) => ({ id, createdAt: 0, lastUsedAt: null });
const refusal = (message: string) =>
	Response.json({ error: { code: "VERIFICATION_FAILED", message } }, { status: 400 });

/** The accounts service as far as the page asks it: who is signed in, and the steps that change that. */
function stubApi(start: { signedIn: boolean; passkeys?: string[] }) {
	const service = {
		signedIn: start.signedIn,
		passkeys: (start.passkeys ?? ["k1"]).map(key),
		passkeysFail: false,
		offline: false,
	};
	const done = () => new Response(null, { status: 204 });
	const challenge = () => Response.json({ challengeId: "c", options: {} });
	const session = (signedIn: boolean, response: Response) => {
		service.signedIn = signedIn;
		return response;
	};
	const routes: Record<string, () => Response> = {
		"GET /api/me": () =>
			Response.json(
				service.signedIn
					? { user: ADA, storage: { used: 1, limit: 2 }, recoveryCodesLeft: 10 }
					: { user: null },
			),
		"GET /api/passkeys": () =>
			service.passkeysFail ? new Response("", { status: 500 }) : Response.json(service.passkeys),
		"POST /api/auth/register/options": challenge,
		"POST /api/auth/register/verify": () => session(true, Response.json({ recoveryCodes: CODES })),
		"POST /api/auth/login/options": challenge,
		"POST /api/auth/recover": () => refusal("That code does not work"),
		"POST /api/auth/logout": () => session(false, done()),
	};
	const removePasskey = (id: string) => {
		service.passkeys = service.passkeys.filter((passkey) => passkey.id !== id);
		return done();
	};
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init: RequestInit) => {
			if (service.offline) throw new TypeError("Failed to fetch");
			if (init.method === "DELETE") return removePasskey(url.split("/").at(-1) ?? "");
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
		const [{ render }, { AccountPage }, { modalState }, { toastState }] = await Promise.all([
			import("solid-js/web"),
			import("./account-page.tsx"),
			import("../../services/modal.ts"),
			import("../../services/toasts.ts"),
		]);
		root = document.createElement("div");
		document.body.append(root);
		const dispose = render(() => <AccountPage />, root);
		cleanUp = () => {
			while (modalState.current() !== undefined) modalState.cancel();
			dispose();
		};
		return { modalState, toastState };
	}
	afterEach(() => {
		cleanUp();
		document.body.replaceChildren();
		vi.unstubAllGlobals();
		passkeyPrompt.authenticate.mockClear();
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
	const type = (field: HTMLInputElement | null, text: string) => {
		if (field === null) throw new Error("the field is not on the page");
		field.value = text;
		field.dispatchEvent(new InputEvent("input", { bubbles: true }));
	};
	const field = (id: string) => root.querySelector<HTMLInputElement>(`#${id}`);
	const focusedText = () => document.activeElement?.textContent?.trim();

	it("leaves focus alone when the first account check answers", LOADS, async () => {
		stubApi({ signedIn: false });
		await mount();
		await shown("Sign in with a passkey");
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
			await shown("Sign in with a passkey");
			await vi.waitFor(() => expect(document.activeElement).toBe(root.querySelector("h1")));
		},
	);

	it(
		"gives new recovery codes focus, then the page heading once they are saved",
		LOADS,
		async () => {
			stubApi({ signedIn: false });
			await mount();
			await shown("Create account");
			type(field("display-name"), "Ada");
			press(await shown("Create account"));

			await vi.waitFor(() => expect(focusedText()).toBe("Save your recovery codes"));
			expect(
				[...root.querySelectorAll(".recovery-codes li")].map((code) => code.textContent),
			).toEqual(CODES);
			await nextFrame();
			expect(focusedText()).toBe("Save your recovery codes");

			press(await shown("I have saved them"));
			await shown("Sign out");
			await vi.waitFor(() => expect(document.activeElement).toBe(root.querySelector("h1")));
		},
	);

	it("runs one action at a time and keeps the pressed button focusable", LOADS, async () => {
		stubApi({ signedIn: true, passkeys: ["k1", "k2"] });
		const { modalState } = await mount();
		const remove = await shown("Remove");
		press(remove);
		remove.click();
		buttons("Make new codes")[0]?.click();
		expect(modalState.current()).toMatchObject({ request: { title: "Remove passkey" } });
		expect(remove.disabled).toBe(false);
		for (const label of ["Remove", "Sign out", "Make new codes", "Add a passkey"])
			expect(buttons(label)[0]?.getAttribute("aria-disabled")).toBe("true");

		modalState.cancel();
		await vi.waitFor(() => expect(remove.getAttribute("aria-disabled")).toBe("false"));
		expect(modalState.current()).toBeUndefined();
		expect(document.activeElement).toBe(remove);
	});

	it(
		"asks for one sign-in at a time, and a cancelled passkey prompt leaves focus on its button",
		LOADS,
		async () => {
			stubApi({ signedIn: false });
			let cancel = (_reason: DOMException) => {};
			passkeyPrompt.authenticate.mockImplementationOnce(
				() =>
					new Promise((_resolve, reject) => {
						cancel = reject;
					}),
			);
			await mount();
			const signIn = await shown("Sign in with a passkey");
			const create = await shown("Create account");
			type(field("display-name"), "Ada");

			press(signIn);
			signIn.click();
			create.click();
			await vi.waitFor(() => expect(passkeyPrompt.authenticate).toHaveBeenCalledTimes(1));
			expect(requests("POST /api/auth/login/options")).toBe(1);
			expect(requests("POST /api/auth/register/options")).toBe(0);
			expect(signIn.disabled).toBe(false);
			expect(signIn.getAttribute("aria-disabled")).toBe("true");
			expect(create.getAttribute("aria-disabled")).toBe("true");

			cancel(new DOMException("", "NotAllowedError"));
			await vi.waitFor(() => expect(signIn.getAttribute("aria-disabled")).toBe("false"));
			expect(create.getAttribute("aria-disabled")).toBe("false");
			expect(root.querySelector('[role="alert"]')).toBeNull();
			expect(document.activeElement).toBe(signIn);
		},
	);

	it("moves focus to the next Remove button, then to Add a passkey", LOADS, async () => {
		const service = stubApi({ signedIn: true, passkeys: ["k1", "k2", "k3"] });
		const { modalState } = await mount();
		await vi.waitFor(() => expect(buttons("Remove")).toHaveLength(3));

		press(buttons("Remove")[1] as HTMLButtonElement);
		modalState.close(true);
		await vi.waitFor(() =>
			expect(service.passkeys.map((passkey) => passkey.id)).toEqual(["k1", "k3"]),
		);
		await vi.waitFor(() => expect(focusedText()).toBe("Remove passkey 2"));

		press(buttons("Remove")[1] as HTMLButtonElement);
		modalState.close(true);
		await vi.waitFor(() => expect(buttons("Remove")).toHaveLength(0));
		await vi.waitFor(() => expect(focusedText()).toBe("Add a passkey"));
	});

	it("offers to load the passkeys again when they could not be loaded", LOADS, async () => {
		const service = stubApi({ signedIn: true });
		service.passkeysFail = true;
		await mount();
		await vi.waitFor(() =>
			expect(root.querySelector('[role="alert"]')?.textContent).toBe(
				"Your passkeys could not be loaded.",
			),
		);
		service.passkeysFail = false;
		press(await shown("Try again"));
		await vi.waitFor(() =>
			expect(root.querySelector(".key-row__name")?.textContent).toBe("Passkey 1"),
		);
		expect(root.querySelector('[role="alert"]')).toBeNull();
		// The button went with the message, so the card's heading takes its focus.
		await vi.waitFor(() => expect(document.activeElement?.id).toBe("passkeys-heading"));
	});

	it(
		"marks a recovery code the service turned down, and names the message as its description",
		LOADS,
		async () => {
			const service = stubApi({ signedIn: false });
			await mount();
			(await shown("Lost your passkeys?")).click();
			const code = field("recovery-code");
			expect(code?.getAttribute("aria-invalid")).toBe("false");
			expect(code?.hasAttribute("aria-describedby")).toBe(false);

			type(code, "aaaa-bbbb");
			press(await shown("Sign in with a recovery code"));
			await vi.waitFor(() => expect(code?.getAttribute("aria-invalid")).toBe("true"));
			const message = document.getElementById(code?.getAttribute("aria-describedby") ?? "");
			expect(message?.textContent).toBe("That code does not work");
			expect(message?.getAttribute("role")).toBe("alert");

			service.offline = true;
			press(await shown("Sign in with a recovery code"));
			await vi.waitFor(() =>
				expect(root.querySelector('[role="alert"]')?.textContent).toBe(
					"Accounts are not available",
				),
			);
			expect(code?.getAttribute("aria-invalid")).toBe("false");
		},
	);

	it("says so when the recovery codes could not be copied", LOADS, async () => {
		stubApi({ signedIn: false });
		vi.stubGlobal("navigator", {
			clipboard: { writeText: () => Promise.reject(new Error("Write permission denied.")) },
		});
		const { toastState } = await mount();
		await shown("Create account");
		type(field("display-name"), "Ada");
		press(await shown("Create account"));
		(await shown("Copy codes")).click();

		await vi.waitFor(() => expect(toastState.toasts()).toHaveLength(1));
		expect(toastState.toasts()[0]).toMatchObject({
			source: { from: "shell" },
			kind: "error",
			message: "Could not copy the codes. Write permission denied.",
		});
		expect(buttons("Copied")).toHaveLength(0);
	});
});
