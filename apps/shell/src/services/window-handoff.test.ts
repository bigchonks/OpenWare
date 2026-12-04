import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handoffState } from "./handoff.ts";
import {
	FILES_EVENT,
	installedTargets,
	sendToInstalled,
	watchWaitingFiles,
} from "./window-handoff.ts";

const inWindow = () =>
	vi.stubGlobal(
		"openwareWindow",
		Object.freeze({ app: "audio-editor", version: "0.1.0", token: "t0" }),
	);

/** A program that answers each request with what `answer` gives for it, and keeps the requests. */
function program(answer: (request: Request) => Response | Promise<Response>) {
	const asked: Request[] = [];
	vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
		const request = new Request(new URL(input, "http://window.test"), init);
		asked.push(request);
		return answer(request);
	});
	return asked;
}

const pathOf = (request: Request) => new URL(request.url).pathname;

afterEach(() => {
	handoffState.discard();
	vi.unstubAllGlobals();
});

describe("the installed apps a file can go to", () => {
	it("are what the program lists, each with an id the platform gives", async () => {
		inWindow();
		const asked = program(() =>
			Response.json({
				targets: [
					{ id: "audio-editor-native", name: "Audio editor (desktop)", project: "audio" },
					{ id: "player", name: "Player" },
					{ id: "../x", name: "Wrong" },
					{ id: "nameless", name: "" },
					null,
				],
			}),
		);
		expect(await installedTargets("My mix & more.wav")).toEqual([
			{
				id: "audio-editor-native",
				name: "Audio editor (desktop)",
				project: "audio",
				installed: true,
			},
			{ id: "player", name: "Player", project: "player", installed: true },
		]);
		expect(asked[0]?.url).toBe(
			"http://window.test/window/handoff/targets?name=My+mix+%26+more.wav",
		);
		expect(asked[0]?.headers.get("X-Openware-Window")).toBe("t0");
	});

	it("are asked for every file when several go together", async () => {
		inWindow();
		const asked = program(() => Response.json({ targets: [] }));
		expect(await installedTargets(["drums.wav", "bass & keys.wav"])).toEqual([]);
		expect(asked[0]?.url).toBe(
			"http://window.test/window/handoff/targets?name=drums.wav&name=bass+%26+keys.wav",
		);
	});

	it("are none in a browser, and none when the program does not answer", async () => {
		const asked = program(() => Response.json({ targets: [{ id: "player", name: "Player" }] }));
		expect(await installedTargets("a.wav")).toEqual([]);
		expect(asked).toEqual([]);
		inWindow();
		program(() => new Response("no", { status: 500 }));
		expect(await installedTargets("a.wav")).toEqual([]);
		vi.stubGlobal("fetch", () => Promise.reject(new Error("gone")));
		expect(await installedTargets("a.wav")).toEqual([]);
		program(() => new Response("not json"));
		expect(await installedTargets("a.wav")).toEqual([]);
	});
});

describe("sending files to an installed app", () => {
	beforeEach(inWindow);
	const bytes = (text: string) => new TextEncoder().encode(text).buffer;
	const ONE = [{ name: "a.wav", data: new ArrayBuffer(1) }];

	it("gives the program each file in turn, then starts the app with all of them in order", async () => {
		const bodies: string[] = [];
		const asked = program(async (request) => {
			if (pathOf(request) === "/window/handoff/files") {
				bodies.push(await request.text());
				return Response.json({ id: `0${bodies.length}` });
			}
			bodies.push(await request.text());
			return Response.json({ ok: true });
		});
		await sendToInstalled("player", [
			{ name: "My drums.wav", data: bytes("drums") },
			{ name: "bass.wav", data: bytes("bass") },
		]);
		expect(asked.map((request) => `${request.method} ${new URL(request.url).pathname}`)).toEqual([
			"POST /window/handoff/files",
			"POST /window/handoff/files",
			"POST /window/handoff",
		]);
		expect(asked[0]?.url).toBe("http://window.test/window/handoff/files?name=My+drums.wav");
		expect(asked[0]?.headers.get("Content-Type")).toBe("application/octet-stream");
		expect(asked[2]?.headers.get("Content-Type")).toBe("application/json");
		expect(asked.every((request) => request.headers.get("X-Openware-Window") === "t0")).toBe(true);
		expect(bodies.slice(0, 2)).toEqual(["drums", "bass"]);
		expect(JSON.parse(bodies[2] ?? "")).toEqual({ target: "player", files: ["01", "02"] });
	});

	it("fails with what the program says, and starts nothing when a file was not taken", async () => {
		const asked = program(() =>
			Response.json(
				{ error: { code: "NOT_FOUND", message: "Player is not installed any more." } },
				{ status: 404 },
			),
		);
		await expect(sendToInstalled("player", ONE)).rejects.toThrow(
			"Player is not installed any more.",
		);
		expect(asked.map(pathOf)).toEqual(["/window/handoff/files"]);
		program(() => new Response("oops", { status: 500 }));
		await expect(sendToInstalled("player", ONE)).rejects.toThrow("The app did not answer.");
		vi.stubGlobal("fetch", () => Promise.reject(new Error("gone")));
		await expect(sendToInstalled("player", ONE)).rejects.toThrow("The app did not answer.");
		program(() => Response.json({ id: "../x" }));
		await expect(sendToInstalled("player", ONE)).rejects.toThrow("The app did not answer.");
	});
});

describe("files that wait at the program", () => {
	const bytes = (text: string) => new TextEncoder().encode(text);

	/** A program that holds these files and gives each once. */
	function holding(files: { id: string; name: string; text: string }[]) {
		return program((request) => {
			const path = pathOf(request);
			if (path === "/window/files")
				return Response.json({
					files: files.map(({ id, name, text }) => ({ id, name, size: text.length })),
				});
			const index = files.findIndex((file) => path === `/window/files/${file.id}`);
			const [file] = index === -1 ? [] : files.splice(index, 1);
			return file === undefined
				? new Response("gone", { status: 404 })
				: new Response(bytes(file.text));
		});
	}

	it("go to the window's app when it starts, all of them in their order", async () => {
		inWindow();
		const files = [
			{ id: "0a", name: "drums.wav", text: "first" },
			{ id: "0b", name: "C:\\Music\\new song.WAV", text: "second" },
		];
		const asked = holding(files);
		const stop = watchWaitingFiles();
		await vi.waitFor(() => expect(handoffState.waitingFor("audio-editor")).not.toBeNull());
		const waiting = handoffState.waitingFor("audio-editor")?.files ?? [];
		expect(waiting.map((file) => [file.name, file.type])).toEqual([
			["drums.wav", "audio/wav"],
			["new song.WAV", "audio/wav"],
		]);
		expect(waiting.map((file) => new TextDecoder().decode(file.data))).toEqual(["first", "second"]);
		expect(asked.map(pathOf)).toEqual(["/window/files", "/window/files/0a", "/window/files/0b"]);
		expect(asked.every((request) => request.headers.get("X-Openware-Window") === "t0")).toBe(true);
		expect(files).toEqual([]);
		stop();
	});

	it("are taken again whenever the program says more arrived, until the page stops watching", async () => {
		inWindow();
		const files: { id: string; name: string; text: string }[] = [];
		const asked = holding(files);
		const stop = watchWaitingFiles();
		await vi.waitFor(() => expect(asked).toHaveLength(1));
		expect(handoffState.pending()).toBeNull();

		files.push({ id: "1c", name: "sent.mp3", text: "sent" });
		window.dispatchEvent(new Event(FILES_EVENT));
		await vi.waitFor(() =>
			expect(handoffState.waitingFor("audio-editor")?.files[0]?.name).toBe("sent.mp3"),
		);

		stop();
		const before = asked.length;
		window.dispatchEvent(new Event(FILES_EVENT));
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(asked).toHaveLength(before);
	});

	it("are left alone in a browser, and a program that fails changes nothing", async () => {
		const asked = program(() => Response.json({ files: [{ id: "0a", name: "a.wav" }] }));
		watchWaitingFiles()();
		expect(asked).toEqual([]);

		inWindow();
		const failing = program((request) =>
			pathOf(request) === "/window/files"
				? Response.json({
						files: [
							{ id: "zz", name: "bad id.wav" },
							{ id: "0a", name: "" },
						],
					})
				: new Response("gone", { status: 404 }),
		);
		const stop = watchWaitingFiles();
		await vi.waitFor(() => expect(failing).toHaveLength(1));
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(failing.map(pathOf)).toEqual(["/window/files"]);
		expect(handoffState.pending()).toBeNull();
		stop();
	});
});
