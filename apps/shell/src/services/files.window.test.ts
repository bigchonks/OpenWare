import { afterEach, beforeEach, expect, it, vi } from "vitest";

const tool = (id: string) => ({
	id,
	name: id,
	project: id,
	capabilities: ["files.open"],
	opens: [],
});

/** The apps of the release, which a test may replace. */
const released = vi.hoisted(() => ({ tools: [] as unknown[] }));
vi.mock("../releases.ts", () => ({
	releases: { tools: () => released.tools, find: () => undefined },
}));

beforeEach(() => {
	released.tools = [tool("viewer"), tool("editor")];
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

type Installed = { id: string; name: string; project: string };

const navigate = vi.hoisted(() => vi.fn());
vi.mock("../router.ts", () => ({ router: { path: () => "/t/viewer", navigate } }));

/** What the page sent the program for a handoff: each request with the text of its body. */
interface Posted {
	request: Request;
	body: string;
}

const pathsOf = (posted: Posted[]) =>
	posted.map(({ request }) => `${request.method} ${new URL(request.url).pathname}`);

/**
 * The shell's file services, in a browser or in a desktop window whose program lists `installed`
 * as the apps that take the files. `posted` collects what the page sends the program, and
 * `refuse` makes the program fail to start the app.
 */
async function services(installed?: Installed[], posted: Posted[] = [], refuse = false) {
	if (installed !== undefined) {
		vi.stubGlobal(
			"openwareWindow",
			Object.freeze({ app: "viewer", version: "0.1.0", token: "t0" }),
		);
		vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
			const request = new Request(new URL(input, "http://window.test"), init);
			const path = new URL(request.url).pathname;
			// The page also asks the program for its state, which is no part of a handoff.
			if (!path.startsWith("/window/handoff")) return Response.json({});
			posted.push({ request, body: await request.clone().text() });
			if (path === "/window/handoff/targets") return Response.json({ targets: installed });
			if (path === "/window/handoff/files") return Response.json({ id: `0${posted.length}` });
			return refuse
				? Response.json(
						{ error: { code: "INTERNAL", message: "It did not start." } },
						{ status: 500 },
					)
				: Response.json({ ok: true });
		});
	}
	URL.createObjectURL = () => "blob:saved";
	URL.revokeObjectURL = () => {};
	vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
	vi.resetModules();
	navigate.mockReset();
	const [files, { toastState }, { modalState }, { handoffState }] = await Promise.all([
		import("./files.ts"),
		import("./toasts.ts"),
		import("./modal.ts"),
		import("./handoff.ts"),
	]);
	return { ...files, toastState, modalState, handoffState };
}

/** The notice that a save shows. */
async function savedNotice(installed?: Installed[], posted: Posted[] = []) {
	const { saveFileFor, toastState, modalState } = await services(installed, posted);
	const saved = await saveFileFor(tool("viewer") as never, {
		name: "mix.wav",
		data: new TextEncoder().encode("RIFF").buffer,
	});
	expect(saved).toBe(true);
	const notice = toastState.toasts().at(-1);
	expect(notice?.message).toBe("Saved mix.wav");
	return { action: notice?.action, toastState, modalState };
}

const NATIVE = { id: "audio-native", name: "Audio editor (desktop)", project: "audio" };
const PLAYER = { id: "player", name: "Player", project: "player" };
const wav = (name: string, text = name) => ({ name, data: new TextEncoder().encode(text).buffer });

it("offers a saved file to another app in a browser", async () => {
	expect((await savedNotice()).action?.label).toBe("Open in another app");
});

it("offers nothing in a desktop window when no installed app takes the file", async () => {
	const posted: Posted[] = [];
	expect((await savedNotice([], posted)).action).toBeUndefined();
	expect(pathsOf(posted)).toEqual(["GET /window/handoff/targets"]);
	const asked = posted[0]?.request;
	expect(new URL(asked?.url ?? "").searchParams.getAll("name")).toEqual(["mix.wav"]);
	expect(asked?.headers.get("X-Openware-Window")).toBe("t0");
});

it("sends the file straight to the one installed app that takes it, named on the notice", async () => {
	const posted: Posted[] = [];
	const { action, toastState, modalState } = await savedNotice([NATIVE], posted);
	expect(action?.label).toBe("Open in Audio editor (desktop)");
	action?.run();
	await vi.waitFor(() =>
		expect(toastState.toasts().at(-1)?.message).toBe("Opened mix.wav in Audio editor (desktop)"),
	);
	expect(modalState.current()?.kind).toBeUndefined();
	expect(pathsOf(posted)).toEqual([
		"GET /window/handoff/targets",
		"POST /window/handoff/files",
		"POST /window/handoff",
	]);
	const [, staged, started] = posted;
	expect(new URL(staged?.request.url ?? "").searchParams.get("name")).toBe("mix.wav");
	expect(staged?.request.headers.get("Content-Type")).toBe("application/octet-stream");
	expect(staged?.body).toBe("RIFF");
	expect(JSON.parse(started?.body ?? "")).toEqual({ target: "audio-native", files: ["02"] });
	expect(posted.every(({ request }) => request.headers.get("X-Openware-Window") === "t0")).toBe(
		true,
	);
});

it("asks which of several installed apps, and sends nothing when the person cancels", async () => {
	const posted: Posted[] = [];
	const { action, toastState, modalState } = await savedNotice([NATIVE, PLAYER], posted);
	expect(action?.label).toBe("Open in another app");
	action?.run();
	await vi.waitFor(() => expect(modalState.current()?.kind).toBe("choose-app"));
	modalState.close(null);
	await Promise.resolve();
	expect(posted.filter(({ request }) => request.method === "POST")).toEqual([]);

	action?.run();
	await vi.waitFor(() => expect(modalState.current()?.kind).toBe("choose-app"));
	modalState.close("player");
	await vi.waitFor(() =>
		expect(toastState.toasts().at(-1)?.message).toBe("Opened mix.wav in Player"),
	);
	expect(JSON.parse(posted.at(-1)?.body ?? "").target).toBe("player");
});

it("sends files an app made straight to the one installed app that opens them all", async () => {
	const posted: Posted[] = [];
	const { sendFilesFor, toastState, modalState } = await services([NATIVE], posted);
	const stems = [wav("drums.wav"), wav("bass.wav")];
	expect(await sendFilesFor(tool("viewer") as never, stems)).toEqual({
		sent: true,
		app: "Audio editor (desktop)",
	});
	expect(modalState.current()).toBeUndefined();
	expect(toastState.toasts().at(-1)?.message).toBe("Opened 2 files in Audio editor (desktop)");
	expect(pathsOf(posted)).toEqual([
		"GET /window/handoff/targets",
		"POST /window/handoff/files",
		"POST /window/handoff/files",
		"POST /window/handoff",
	]);
	const names = new URL(posted[0]?.request.url ?? "").searchParams.getAll("name");
	expect(names).toEqual(["drums.wav", "bass.wav"]);
	expect([posted[1]?.body, posted[2]?.body]).toEqual(["drums.wav", "bass.wav"]);
	expect(JSON.parse(posted[3]?.body ?? "")).toEqual({
		target: "audio-native",
		files: ["02", "03"],
	});
	expect(navigate).not.toHaveBeenCalled();
});

it("asks which installed app when several open the files, and sends nothing on Cancel", async () => {
	const posted: Posted[] = [];
	const { sendFilesFor, toastState, modalState } = await services([NATIVE, PLAYER], posted);
	const cancelled = sendFilesFor(tool("viewer") as never, [wav("mix.wav")]);
	await vi.waitFor(() => expect(modalState.current()?.kind).toBe("choose-app"));
	modalState.close(null);
	expect(await cancelled).toEqual({ sent: false, app: null });
	expect(pathsOf(posted)).toEqual(["GET /window/handoff/targets"]);

	const sending = sendFilesFor(tool("viewer") as never, [wav("mix.wav")]);
	await vi.waitFor(() => expect(modalState.current()?.kind).toBe("choose-app"));
	modalState.close("player");
	expect(await sending).toEqual({ sent: true, app: "Player" });
	expect(toastState.toasts().at(-1)?.message).toBe("Opened mix.wav in Player");
});

it("says so when no installed app opens the files", async () => {
	const { sendFilesFor, toastState } = await services([]);
	expect(await sendFilesFor(tool("viewer") as never, [wav("mix.wav")])).toEqual({
		sent: false,
		app: null,
	});
	expect(toastState.toasts().at(-1)).toMatchObject({
		message: "No installed app opens mix.wav.",
		kind: "info",
	});
	await sendFilesFor(tool("viewer") as never, [wav("a.wav"), wav("b.wav")]);
	expect(toastState.toasts().at(-1)?.message).toBe("No installed app opens these files.");
});

it("fails the app's call, and says why, when the program cannot start the app", async () => {
	const { sendFilesFor, toastState } = await services([NATIVE], [], true);
	await expect(sendFilesFor(tool("viewer") as never, [wav("mix.wav")])).rejects.toMatchObject({
		code: "INTERNAL",
		message: "It did not start.",
	});
	expect(toastState.toasts().at(-1)).toMatchObject({
		message: "Could not open mix.wav in Audio editor (desktop). It did not start.",
		kind: "error",
	});
});

it("on the website always asks which app, hands it the files and opens it in this tab", async () => {
	vi.useFakeTimers();
	try {
		const { sendFilesFor, modalState, handoffState } = await services();
		const sending = sendFilesFor(tool("viewer") as never, [wav("drums.wav"), wav("bass.wav")]);
		await vi.waitFor(() => expect(modalState.current()?.kind).toBe("choose-app"));
		const request = modalState.current();
		if (request?.kind !== "choose-app") throw new Error("no dialog");
		expect([request.file, request.several]).toEqual(["2 files", true]);
		// The app that sends is never offered its own files.
		expect(request.apps.map((app) => app.id)).toEqual(["editor"]);
		modalState.close("editor");
		expect(await sending).toEqual({ sent: true, app: "editor" });
		expect(handoffState.waitingFor("editor")?.files.map((file) => file.name)).toEqual([
			"drums.wav",
			"bass.wav",
		]);
		// The answer goes to the app before the tab leaves it.
		expect(navigate).not.toHaveBeenCalled();
		vi.advanceTimersByTime(0);
		expect(navigate).toHaveBeenCalledWith("/t/editor");
		handoffState.discard();

		const cancelled = sendFilesFor(tool("viewer") as never, [wav("mix.wav")]);
		await vi.waitFor(() => expect(modalState.current()?.kind).toBe("choose-app"));
		modalState.close(null);
		expect(await cancelled).toEqual({ sent: false, app: null });
		expect(handoffState.pending()).toBeNull();
	} finally {
		vi.useRealTimers();
	}
});

it("on the website says so when no other app opens the files", async () => {
	released.tools = [tool("editor"), { ...tool("viewer"), opens: [".wav"] }];
	const { sendFilesFor, toastState, modalState } = await services();
	const pictures = [wav("a.png"), wav("b.png")];
	expect(await sendFilesFor(tool("editor") as never, pictures)).toEqual({ sent: false, app: null });
	expect(toastState.toasts().at(-1)).toMatchObject({
		message: "No other app opens these files.",
		kind: "info",
	});
	expect(await sendFilesFor(tool("editor") as never, [wav("a.png")])).toEqual({
		sent: false,
		app: null,
	});
	expect(toastState.toasts().at(-1)?.message).toBe("No other app opens a.png.");
	expect(modalState.current()).toBeUndefined();
});
