import { vi } from "vitest";

// What the assistant's tools use of the window around an app, which these tests do without.

/** The document that is open, as the page would know it. */
const opened = vi.hoisted(() => {
	const held: { document: unknown } = { document: undefined };
	(globalThis as Record<string, unknown>).openedInTest = held;
	return held;
});

vi.mock("../../apps/shell/src/services/assistant/documents.ts", () => ({
	openDocument: () => opened.document,
	shownDocument: () => opened.document,
}));
vi.mock("../../apps/shell/src/services/account.ts", () => ({
	account: { state: () => ({ status: "signed-out" }) },
}));
vi.mock("../../apps/shell/src/services/cloud.ts", () => ({}));
vi.mock("../../apps/shell/src/services/files.ts", () => ({ downloadFile: () => undefined }));
vi.mock("../../apps/shell/src/services/handoff.ts", () => ({ typeFromName: () => "" }));
vi.mock("../../apps/shell/src/releases.ts", () => ({
	releases: {
		find: (id: string) => ({ id, name: id }),
		tools: () => [
			{ id: "press", name: "Press" },
			{ id: "slides", name: "Slides" },
		],
	},
}));
