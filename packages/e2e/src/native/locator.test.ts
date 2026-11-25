import { describe, expect, it } from "vitest";
import type { Atspi, NodeRef, State } from "./atspi.ts";
import { NativeLocator } from "./locator.ts";

interface Node {
	role: string;
	name: string;
	states: State[];
}

const WINDOW: NodeRef = { bus: ":1.0", path: "/window" };

/** A locator over a window whose children are `nodes`, which a test changes as an app would. */
function tree(nodes: Node[]) {
	const walks = { count: 0 };
	const node = (ref: NodeRef): Node => {
		const found = nodes[Number(ref.path)];
		if (found === undefined) throw new Error("the object is gone");
		return found;
	};
	const atspi = {
		children: async (ref: NodeRef) => {
			if (ref !== WINDOW) return [];
			walks.count++;
			return nodes.map((_, index) => ({ bus: WINDOW.bus, path: String(index) }));
		},
		role: async (ref: NodeRef) => node(ref).role,
		name: async (ref: NodeRef) => node(ref).name,
		states: async (ref: NodeRef) => new Set(node(ref).states),
	} as unknown as Atspi;
	const window = new NativeLocator(atspi, async () => [WINDOW]);
	return { dialogs: window.getByRole("dialog"), walks };
}

const dialog = (name: string, ...states: State[]): Node => ({ role: "dialog", name, states });

describe("NativeLocator.waitFor", () => {
	it("does not take several showing matches for a hidden object", async () => {
		const { dialogs } = tree([dialog("Export", "showing"), dialog("Metadata", "showing")]);
		await expect(dialogs.waitFor("hidden", 300)).rejects.toThrow("matches 2 objects; use nth()");
		await expect(dialogs.waitFor("visible", 300)).rejects.toThrow("matches 2 objects; use nth()");
		await expect(dialogs.isVisible()).rejects.toThrow("matches 2 objects; use nth()");
		await dialogs.first().waitFor("visible", 300);
	});

	it("counts matches for attached and detached however many there are", async () => {
		const nodes = [dialog("Export", "showing"), dialog("Metadata", "showing")];
		const { dialogs } = tree(nodes);
		await dialogs.waitFor("attached", 300);
		await expect(dialogs.waitFor("detached", 300)).rejects.toThrow("did not become detached");
		nodes.length = 0;
		await dialogs.waitFor("detached", 300);
	});

	it("follows one object as it shows, hides and goes", async () => {
		const nodes = [dialog("Export")];
		const { dialogs, walks } = tree(nodes);
		expect(await dialogs.isVisible()).toBe(false);
		expect(walks.count).toBe(1);
		await dialogs.waitFor("hidden", 300);
		await expect(dialogs.waitFor("visible", 300)).rejects.toThrow("did not become visible");
		setTimeout(() => nodes[0]?.states.push("showing"), 150);
		await dialogs.waitFor("visible", 2000);
		expect(await dialogs.isVisible()).toBe(true);
		nodes.length = 0;
		await dialogs.waitFor("hidden", 300);
		expect(await dialogs.isVisible()).toBe(false);
	});

	it("takes an object that goes while its states are read as not showing", async () => {
		const { dialogs } = tree([dialog("Export", "showing")]);
		const gone = new NativeLocator(
			{
				children: async (ref: NodeRef) => (ref === WINDOW ? [{ bus: WINDOW.bus, path: "0" }] : []),
				role: async () => "dialog",
				name: async () => "Export",
				states: async () => {
					throw new Error("the object is gone");
				},
			} as unknown as Atspi,
			async () => [WINDOW],
		).getByRole("dialog");
		expect(await dialogs.isVisible()).toBe(true);
		expect(await gone.isVisible()).toBe(false);
		await gone.waitFor("hidden", 300);
	});
});

describe("NativeLocator.names", () => {
	it("leaves out an object that goes while its name is read", async () => {
		const listed = new NativeLocator(
			{
				children: async (ref: NodeRef) =>
					ref === WINDOW ? ["0", "1"].map((path) => ({ bus: WINDOW.bus, path })) : [],
				role: async () => "dialog",
				name: async (ref: NodeRef) => {
					if (ref.path === "0") throw new Error("the object is gone");
					return "Metadata";
				},
			} as unknown as Atspi,
			async () => [WINDOW],
		).getByRole("dialog");
		expect(await listed.names()).toEqual(["Metadata"]);
	});
});
