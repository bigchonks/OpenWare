import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LibraryApp } from "../library.ts";

const services = vi.hoisted(() => ({
	apps: [] as LibraryApp[],
	fresh: true,
	calls: [] as string[],
}));
vi.mock("../library.ts", async (original) => {
	const change = (id: string, to: Partial<LibraryApp>) => {
		services.apps = services.apps.map((app) => (app.id === id ? { ...app, ...to } : app));
	};
	return {
		...(await original<typeof import("../library.ts")>()),
		library: {
			state: () => ({ apps: services.apps }),
			find: (id: string) => services.apps.find((app) => app.id === id),
			install: async (id: string) => {
				services.calls.push(`install ${id}`);
				change(id, { standing: "installed", installed: "0.1.0", assistant: true });
			},
			start: async (id: string) => {
				services.calls.push(`start ${id}`);
				change(id, { running: true });
			},
			letAssistantIn: async (id: string) => {
				services.calls.push(`let in ${id}`);
				change(id, { assistant: true });
			},
		},
	};
});
vi.mock("../app-link.ts", () => ({
	askInstalled: () => async () => "answer",
	openedFresh: async () => services.fresh,
}));

const { installedDocument, lastInstalled, listInstalled, newInstalled } = await import(
	"./installed.ts"
);

const app = (id: string, to: Partial<LibraryApp> = {}): LibraryApp => ({
	id,
	name: id,
	standing: "installed",
	installed: "0.1.0",
	version: "0.1.0",
	size: 1,
	installable: false,
	busy: null,
	problem: null,
	notice: null,
	running: false,
	assistant: true,
	...to,
});

let agrees: boolean;
const asked: string[] = [];
const permit = () => ({
	signal: new AbortController().signal,
	ask: async (question: string) => {
		asked.push(question);
		return agrees;
	},
});

beforeEach(() => {
	services.apps = [
		app("press"),
		app("slides", { standing: "browser", installed: null, installable: true, assistant: false }),
		app("wave", { assistant: false }),
	];
	services.fresh = true;
	services.calls.length = 0;
	asked.length = 0;
	agrees = true;
});

describe("the assistant's documents in the Openware app", () => {
	it("are the windows of installed apps, started when one is asked for", async () => {
		expect(installedDocument("press")).toBeUndefined();
		const document = await newInstalled("press", permit());
		expect([document.id, document.fresh]).toEqual(["press", true]);
		expect(services.calls).toEqual(["start press"]);
		expect(asked).toEqual([]);
		expect(lastInstalled()?.id).toBe("press");
		expect(await listInstalled("")).toContain("press  the document in press's window, open now");
	});

	it("hold the person's work when the window was open already or opened on earlier work", async () => {
		services.apps = [app("press", { running: true })];
		expect((await newInstalled("press", permit())).fresh).toBe(false);
		services.apps = [app("press")];
		services.fresh = false;
		expect((await newInstalled("press", permit())).fresh).toBe(false);
	});

	it("install an app only once the person agreed", async () => {
		agrees = false;
		await expect(newInstalled("slides", permit())).rejects.toThrow("declined");
		expect(services.calls).toEqual([]);
		agrees = true;
		await newInstalled("slides", permit());
		expect(asked).toEqual(["Install slides?", "Install slides?"]);
		expect(services.calls).toEqual(["install slides", "start slides"]);
	});

	it("ask before the assistant is let into an app that keeps agents out", async () => {
		await newInstalled("wave", permit());
		expect(asked).toEqual(["Let the assistant work in wave?"]);
		expect(services.calls).toEqual(["let in wave", "start wave"]);
	});
});
