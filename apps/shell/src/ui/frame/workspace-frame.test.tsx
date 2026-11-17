import { render } from "solid-js/web";
import { afterEach, expect, it, vi } from "vitest";
import { account } from "../../services/account.ts";
import { WorkspaceFrame } from "./workspace-frame.tsx";

vi.mock("../../releases.ts", () => ({
	releases: {
		find: (id: string) =>
			id === "viewer" ? { id: "viewer", name: "Viewer", project: "viewer" } : undefined,
	},
}));
// The theme service asks the browser for its colour scheme on import, which jsdom cannot answer.
vi.mock("../theme-switch.tsx", () => ({ ThemeSwitch: () => null }));

let dispose = () => {};
afterEach(() => {
	dispose();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

it("names each bar action in a tooltip, since narrow screens show only its icon", async () => {
	const ada = { id: "u", displayName: "Ada", plan: "free" };
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => Response.json({ user: ada })),
	);
	dispose = render(() => <WorkspaceFrame id="viewer">app</WorkspaceFrame>, document.body);
	const action = (label: string) =>
		[...document.querySelectorAll<HTMLElement>(".workspace-bar__actions .button")].find(
			(candidate) => candidate.textContent === label,
		);

	expect(action("Details")?.title).toBe("Details");
	expect(action("Sign in")?.title).toBe("Sign in");
	await account.refresh();
	expect(action("Account")?.title).toBe("Account");

	const focus = action("Focus mode");
	expect(focus?.title).toBe("Focus mode");
	focus?.click();
	expect(focus?.title).toBe("Exit focus mode");
	expect(focus?.textContent).toBe("Focus mode");
});
