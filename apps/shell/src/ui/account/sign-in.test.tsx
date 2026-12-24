import { afterEach, describe, expect, it, vi } from "vitest";

const ADA = { id: "u", displayName: "Ada", plan: "free" };
const LOADS = { timeout: 20_000 };

interface Service {
	signedIn: boolean;
	methods: { email: boolean; google: boolean };
	account: { email: string; hasPassword: boolean; google: string | null };
	/** Answers that stand in for the usual ones, by route. */
	answers: Record<string, () => Response>;
	/** The JSON bodies the page sent, by route. */
	sent: Record<string, Record<string, unknown>[]>;
}

/** The accounts service as far as signing in asks it. */
function stubApi(start: Partial<Service> = {}): Service {
	const service: Service = {
		signedIn: false,
		methods: { email: true, google: true },
		account: { email: "ada@gmail.com", hasPassword: false, google: null },
		answers: {},
		sent: {},
		...start,
	};
	const signIn = () => {
		service.signedIn = true;
		return Response.json({ user: ADA });
	};
	const done = () => new Response(null, { status: 204 });
	const routes: Record<string, () => Response> = {
		"GET /api/me": () =>
			Response.json(
				service.signedIn
					? { user: ADA, methods: service.methods, ...service.account }
					: { user: null, methods: service.methods },
			),
		"POST /api/auth/password/login": signIn,
		"POST /api/auth/email/sign-up": () => Response.json({ codeId: "code-1" }),
		"POST /api/auth/email/verify": signIn,
		"POST /api/auth/password/reset": () => Response.json({ codeId: "code-2" }),
		"POST /api/auth/password/reset/verify": signIn,
		"PUT /api/account/password": () => {
			service.account.hasPassword = true;
			return done();
		},
		"POST /api/account/email": () => Response.json({ codeId: "code-3" }),
		"POST /api/account/email/verify": () => {
			service.account.email = "ada@example.com";
			return done();
		},
		"DELETE /api/account/google": () => {
			service.account.google = null;
			return done();
		},
	};
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init: RequestInit) => {
			const route = `${init.method} ${url}`;
			if (typeof init.body === "string")
				service.sent[route] = [...(service.sent[route] ?? []), JSON.parse(init.body)];
			return (service.answers[route] ?? routes[route])?.() ?? new Response("", { status: 404 });
		}),
	);
	return service;
}

const refusal = (code: string, message: string, status = 400) =>
	Response.json({ error: { code, message } }, { status });

describe("signing in with every method on", () => {
	let root: HTMLElement;
	let cleanUp = () => {};

	afterEach(() => {
		cleanUp();
		document.body.replaceChildren();
		localStorage.clear();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	async function modules() {
		vi.resetModules();
		const [web, panel, methods, complete, accounts, toasts, routing] = await Promise.all([
			import("solid-js/web"),
			import("./sign-in.tsx"),
			import("./sign-in-methods.tsx"),
			import("../pages/auth-complete-page.tsx"),
			import("../../services/account.ts"),
			import("../../services/toasts.ts"),
			import("../../router.ts"),
		]);
		root = document.createElement("div");
		document.body.append(root);
		return { ...web, ...panel, ...methods, ...complete, ...accounts, ...toasts, ...routing };
	}

	/** The sign-in panel, once the page knows who is signed in and which ways are offered. */
	async function mountPanel() {
		const loaded = await modules();
		const signedIn = vi.fn();
		await loaded.account.refresh();
		cleanUp = loaded.render(() => <loaded.SignIn onSignedIn={signedIn} />, root);
		return { ...loaded, signedIn };
	}

	const button = (label: string) => {
		const all = [...root.querySelectorAll("button")];
		const found =
			all.find((candidate) => candidate.textContent === label) ??
			all.find((candidate) => candidate.textContent?.startsWith(label));
		if (found === undefined) throw new Error(`No button "${label}"`);
		return found;
	};
	const field = (id: string) => {
		const found = root.querySelector<HTMLInputElement>(`#${id}`);
		if (found === null) throw new Error(`No field #${id}`);
		return found;
	};
	const type = (id: string, value: string) => {
		const input = field(id);
		input.value = value;
		input.dispatchEvent(new InputEvent("input", { bubbles: true }));
	};
	const title = () => root.querySelector(".auth__title")?.textContent;
	const error = () => root.querySelector('[role="alert"]')?.textContent ?? null;
	const status = () => root.querySelector('[role="status"]');

	it("offers Google and a password, and signs in with the password", LOADS, async () => {
		const service = stubApi();
		const { signedIn } = await mountPanel();
		expect(title()).toBe("Sign in to Openware");
		expect(button("Continue with Google").className).toContain("button--secondary");
		expect(field("sign-in-email").autocomplete).toBe("username");
		expect(field("sign-in-password").type).toBe("password");
		button("Show").click();
		expect(field("sign-in-password").type).toBe("text");
		expect(button("Hide").getAttribute("aria-pressed")).toBe("true");

		service.answers["POST /api/auth/password/login"] = () =>
			refusal("VERIFICATION_FAILED", "Wrong email address or password");
		type("sign-in-email", "ada@example.com");
		type("sign-in-password", "not the password");
		button("Sign in").click();
		await vi.waitFor(() => expect(error()).toBe("Wrong email address or password"));
		expect(field("sign-in-password").getAttribute("aria-invalid")).toBe("true");
		expect(field("sign-in-password").getAttribute("aria-describedby")).toBe("sign-in-error");
		expect(signedIn).not.toHaveBeenCalled();

		delete service.answers["POST /api/auth/password/login"];
		type("sign-in-password", "correct horse battery");
		button("Sign in").click();
		await vi.waitFor(() => expect(signedIn).toHaveBeenCalledTimes(1));
		expect(service.sent["POST /api/auth/password/login"]?.at(-1)).toEqual({
			email: "ada@example.com",
			password: "correct horse battery",
		});
	});

	it(
		"creates an account once the emailed code is typed, and sends a new code on request",
		LOADS,
		async () => {
			const service = stubApi();
			const { signedIn } = await mountPanel();
			button("Create an account").click();
			await vi.waitFor(() => expect(title()).toBe("Create your account"));
			expect(button("Create account").disabled).toBe(true);
			type("display-name", " Ada ");
			type("sign-up-email", "ada@example.com");
			type("new-password", "correct horse battery");
			button("Create account").click();
			await vi.waitFor(() => expect(title()).toBe("Check your email"));
			expect(service.sent["POST /api/auth/email/sign-up"]).toEqual([
				{ displayName: "Ada", email: "ada@example.com", password: "correct horse battery" },
			]);
			expect(root.querySelector(".auth__lead")?.textContent).toContain("ada@example.com");
			await vi.waitFor(() => expect(document.activeElement).toBe(field("email-code")));

			button("Use a different address").click();
			await vi.waitFor(() => expect(title()).toBe("Create your account"));
			expect(field("sign-up-email").value).toBe("ada@example.com");
			expect(field("new-password").value).toBe("correct horse battery");
			button("Create account").click();
			await vi.waitFor(() => expect(title()).toBe("Check your email"));

			button("Send a new code").click();
			await vi.waitFor(() => expect(status()?.textContent).toBe("A new code is on its way."));
			expect(status()?.className).toBe("auth__notice");
			expect(service.sent["POST /api/auth/email/sign-up"]).toHaveLength(3);

			service.answers["POST /api/auth/email/verify"] = () =>
				refusal("VERIFICATION_FAILED", "That code is not right");
			type("email-code", "12a34 56");
			expect(field("email-code").value).toBe("123456");
			await vi.waitFor(() => expect(error()).toBe("That code is not right"));
			expect(field("email-code").getAttribute("aria-invalid")).toBe("true");
			delete service.answers["POST /api/auth/email/verify"];
			type("email-code", "654321");
			await vi.waitFor(() => expect(signedIn).toHaveBeenCalledTimes(1));
			expect(service.sent["POST /api/auth/email/verify"]?.at(-1)).toEqual({
				codeId: "code-1",
				code: "654321",
			});
		},
	);

	it(
		"resets a password with the emailed code, carrying the address but no password",
		LOADS,
		async () => {
			const service = stubApi();
			const { signedIn } = await mountPanel();
			type("sign-in-email", "ada@example.com");
			type("sign-in-password", "forgotten");
			button("Forgot password?").click();
			await vi.waitFor(() => expect(title()).toBe("Reset your password"));
			expect(field("reset-email").value).toBe("ada@example.com");
			button("Send code").click();
			await vi.waitFor(() => expect(title()).toBe("Set a new password"));
			expect(field("reset-password").value).toBe("");
			expect(button("Set password and sign in").disabled).toBe(true);

			service.answers["POST /api/auth/password/reset/verify"] = () =>
				refusal("WEAK_PASSWORD", "Use at least 8 characters");
			type("reset-code", "123456");
			type("reset-password", "short");
			button("Set password and sign in").click();
			await vi.waitFor(() => expect(error()).toBe("Use at least 8 characters"));
			expect(field("reset-password").getAttribute("aria-invalid")).toBe("true");
			expect(field("reset-code").getAttribute("aria-invalid")).toBe("false");

			delete service.answers["POST /api/auth/password/reset/verify"];
			type("reset-password", "a brand new password");
			button("Set password and sign in").click();
			await vi.waitFor(() => expect(signedIn).toHaveBeenCalledTimes(1));
			expect(service.sent["POST /api/auth/password/reset/verify"]?.at(-1)).toEqual({
				codeId: "code-2",
				code: "123456",
				password: "a brand new password",
			});
		},
	);

	it("opens Google in its own window and hears there how it went", LOADS, async () => {
		const service = stubApi();
		const open = vi.spyOn(window, "open").mockReturnValue({} as Window);
		const { signedIn } = await mountPanel();
		button("Continue with Google").click();
		const [address, name, features] = open.mock.calls[0] ?? [];
		const started = new URL(String(address), location.origin);
		expect(started.pathname).toBe("/api/auth/google/start");
		expect(Object.fromEntries(started.searchParams)).toEqual({
			intent: "sign-in",
			return: `${location.pathname}${location.search}`,
			mode: "popup",
		});
		expect(name).toBe("openware-google");
		expect(features).toContain("popup");
		expect(status()?.textContent).toBe("Continue in the Google window.");

		const heard = (key: string, newValue: string) =>
			window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
		heard(
			"openware.account.google-failed",
			"1 That Google account is connected to another Openware account",
		);
		await vi.waitFor(() =>
			expect(error()).toBe("That Google account is connected to another Openware account"),
		);
		expect(status()?.textContent).toBe("");
		heard("openware.account.google-failed", "2 ");
		await vi.waitFor(() => expect(error()).toBeNull());

		service.signedIn = true;
		heard("openware.account.changed", "3");
		await vi.waitFor(() => expect(signedIn).toHaveBeenCalledTimes(1));
	});

	it("leaves out what the service is not set up for", LOADS, async () => {
		stubApi({ methods: { email: false, google: true } });
		await mountPanel();
		expect(button("Continue with Google").hasAttribute("data-autofocus")).toBe(true);
		expect(root.querySelector("#sign-in-email")).toBeNull();
		button("Create an account").click();
		await vi.waitFor(() => expect(title()).toBe("Create your account"));
		expect(root.querySelector("#sign-up-email")).toBeNull();
		expect(button("Continue with Google")).toBeDefined();
	});

	it("says so where no way to sign in is set up", LOADS, async () => {
		stubApi({ methods: { email: false, google: false } });
		await mountPanel();
		expect(root.querySelector(".notice--warning")?.textContent).toContain("not set up");
		expect(root.querySelectorAll("button, input")).toHaveLength(0);
	});

	it("runs one step at a time and keeps the pressed button focusable", LOADS, async () => {
		const service = stubApi();
		const { signedIn } = await mountPanel();
		const { promise, resolve } = Promise.withResolvers<Response>();
		service.answers["POST /api/auth/password/login"] = () => promise as unknown as Response;
		type("sign-in-email", "ada@example.com");
		type("sign-in-password", "correct horse battery");
		const signIn = button("Sign in");
		signIn.focus();
		signIn.click();
		signIn.click();
		button("Create an account").click();
		await vi.waitFor(() => expect(signIn.getAttribute("aria-disabled")).toBe("true"));
		expect(signIn.disabled).toBe(false);
		expect(signIn.querySelector(".spinner")).not.toBeNull();
		expect(title()).toBe("Sign in to Openware");
		expect(service.sent["POST /api/auth/password/login"]).toHaveLength(1);
		resolve(refusal("VERIFICATION_FAILED", "Wrong email address or password"));
		await vi.waitFor(() => expect(signIn.getAttribute("aria-disabled")).toBe("false"));
		expect(document.activeElement).toBe(signIn);
		expect(signedIn).not.toHaveBeenCalled();
	});

	it("ends a Google window by telling the page that opened it, then closing", LOADS, async () => {
		stubApi({ signedIn: true });
		const close = vi.spyOn(window, "close").mockImplementation(() => {});
		history.replaceState(
			null,
			"",
			"/auth/complete?mode=popup&intent=sign-in&return=%2Ffiles&error=taken",
		);
		const { render, AuthCompletePage } = await modules();
		cleanUp = render(() => <AuthCompletePage />, root);
		await vi.waitFor(() => expect(close).toHaveBeenCalled());
		expect(localStorage.getItem("openware.account.google-failed")).toMatch(
			/^\d+ That Google account is connected to another Openware account$/,
		);
		expect(localStorage.getItem("openware.account.changed")).toBeNull();
		// A window the browser keeps open says what happened and leads on.
		await vi.waitFor(() =>
			expect(root.querySelector("h1")?.textContent).toBe("The sign-in did not complete"),
		);
		expect(root.querySelector("a")?.getAttribute("href")).toBe("/files");
	});

	it(
		"tells the page that opened it nothing but the end of a cancelled sign-in",
		LOADS,
		async () => {
			stubApi();
			vi.spyOn(window, "close").mockImplementation(() => {});
			history.replaceState(null, "", "/auth/complete?mode=popup&return=%2F&error=cancelled");
			const { render, AuthCompletePage } = await modules();
			cleanUp = render(() => <AuthCompletePage />, root);
			await vi.waitFor(() =>
				expect(root.querySelector("h1")?.textContent).toBe("The sign-in was cancelled"),
			);
			expect(localStorage.getItem("openware.account.google-failed")).toMatch(/^\d+ $/);
			expect(root.querySelector(".lead")?.textContent).toBe("You can close this window.");
		},
	);

	it("goes back to where the user was when the page itself went to Google", LOADS, async () => {
		stubApi({ signedIn: true });
		history.replaceState(null, "", "/auth/complete?mode=redirect&return=%2F%2Fevil.example");
		const { render, AuthCompletePage, toastState } = await modules();
		cleanUp = render(() => <AuthCompletePage />, root);
		await vi.waitFor(() => expect(location.pathname).toBe("/"));
		expect(localStorage.getItem("openware.account.changed")).not.toBeNull();
		expect(toastState.toasts().at(-1)?.message).toBe("Signed in as Ada");
	});

	it(
		"sets a password, changes the address and disconnects Google from the account",
		LOADS,
		async () => {
			const service = stubApi({
				signedIn: true,
				account: { email: "ada@gmail.com", hasPassword: false, google: "ada@gmail.com" },
			});
			const { render, SignInMethodsCard, account, toastState } = await modules();
			await account.refresh();
			const run = (action: () => Promise<void>) => void action();
			cleanUp = render(() => <SignInMethodsCard busy={false} run={run} />, root);
			expect(root.textContent).toContain("Connected as ada@gmail.com.");

			button("Change").click();
			await vi.waitFor(() => expect(document.activeElement).toBe(field("account-email")));
			type("account-email", "ada@example.com");
			button("Send code").click();
			await vi.waitFor(() => expect(document.activeElement).toBe(field("account-email-code")));
			type("account-email-code", "123456");
			await vi.waitFor(() => expect(root.textContent).toContain("ada@example.com"));
			await vi.waitFor(() => expect(root.querySelector(".method-form")).toBeNull());
			expect(service.sent["POST /api/account/email/verify"]).toEqual([
				{ codeId: "code-3", code: "123456" },
			]);
			expect(document.activeElement?.id).toBe("change-email");

			button("Set a password").click();
			await vi.waitFor(() => expect(document.activeElement).toBe(field("account-password")));
			expect(root.querySelector("#current-password")).toBeNull();
			type("account-password", "correct horse battery");
			button("Set password").click();
			await vi.waitFor(() => expect(root.textContent).toContain("Set. Signs you in"));
			expect(service.sent["PUT /api/account/password"]).toEqual([
				{ password: "correct horse battery" },
			]);
			expect(toastState.toasts().at(-1)?.message).toBe("Password set");

			button("Disconnect").click();
			await vi.waitFor(() => expect(root.textContent).toContain("Not connected."));
			expect(button("Connect").id).toBe("connect-google");
		},
	);
});
