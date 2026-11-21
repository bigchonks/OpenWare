import { toArrayBuffer } from "../binary.ts";
import { createSuite, type Suite } from "../client.ts";
import { createDispatcher, type Handlers } from "../dispatch.ts";
import { SuiteError } from "../errors.ts";
import {
	CAPABILITIES,
	type Capability,
	type EventMap,
	PROTOCOL_VERSION,
	SCRATCH_MAX_FILES,
} from "../protocol.ts";
import { themeFor } from "../theme.ts";
import type { Transport } from "../transport.ts";
import type {
	DialogRequest,
	OpenedFile,
	ScratchEntry,
	TelemetryEvent,
	Theme,
	ToastRequest,
} from "../types.ts";
import { createServiceHandlers, createServiceState, type ServiceState } from "./services.ts";

export interface FakePlatformOptions extends Partial<ServiceState> {
	toolId?: string;
	/** Granted capabilities. Defaults to every capability. */
	capabilities?: Capability[];
	/** Allowed telemetry event names. Defaults to allowing any name. */
	telemetryEvents?: string[];
	theme?: Theme;
	/** The shell's language. Defaults to English. */
	language?: string;
	scratchQuota?: number;
	/** Answers ui.dialog. Defaults to confirming. */
	answerDialog?: (request: DialogRequest) => boolean;
}

export interface SavedFile {
	name: string;
	type: string;
	data: ArrayBuffer;
}

export interface FakePlatform extends ServiceState {
	suite: Suite;
	/** Files returned by the next files.open call. An empty queue means the user cancelled. */
	queueFiles(...files: OpenedFile[]): void;
	setTheme(theme: Theme): void;
	setLanguage(language: string): void;
	saved: SavedFile[];
	toasts: ToastRequest[];
	dialogs: DialogRequest[];
	events: TelemetryEvent[];
	scratch: Map<string, ArrayBuffer>;
	calls: { method: string; params: unknown }[];
}

/** Builds a file for files.open from text or bytes. */
export function fakeFile(name: string, content: string | Uint8Array, type = ""): OpenedFile {
	const bytes =
		typeof content === "string" ? new TextEncoder().encode(content) : new Uint8Array(content);
	return { name, type, size: bytes.byteLength, lastModified: 0, data: bytes.buffer };
}

type ScratchMethods = Extract<keyof Handlers, `storage.scratch.${string}`>;

function scratchHandlers(platform: FakePlatform, quota: number): Pick<Handlers, ScratchMethods> {
	const used = (): number =>
		[...platform.scratch.values()].reduce((sum, data) => sum + data.byteLength, 0);
	return {
		"storage.scratch.read": ({ path }) => platform.scratch.get(path) ?? null,
		"storage.scratch.write": async ({ path, data }) => {
			const bytes = await toArrayBuffer(data);
			const previous = platform.scratch.get(path);
			if (previous === undefined && platform.scratch.size >= SCRATCH_MAX_FILES) {
				throw new SuiteError(
					"QUOTA_EXCEEDED",
					`Scratch storage holds at most ${SCRATCH_MAX_FILES} files`,
				);
			}
			if (used() - (previous?.byteLength ?? 0) + bytes.byteLength > quota) {
				throw new SuiteError("QUOTA_EXCEEDED", "Scratch storage quota exceeded");
			}
			platform.scratch.set(path, bytes);
			return null;
		},
		"storage.scratch.delete": ({ path }) => {
			platform.scratch.delete(path);
			return null;
		},
		"storage.scratch.list": (): ScratchEntry[] =>
			[...platform.scratch].map(([path, data]) => ({ path, size: data.byteLength })),
		"storage.scratch.usage": () => ({ used: used(), quota }),
	};
}

function platformHandlers(
	platform: FakePlatform,
	options: FakePlatformOptions,
	queue: OpenedFile[][],
): Handlers {
	return {
		"files.open": ({ multiple }) => {
			const files = queue.shift() ?? [];
			return multiple === true ? files : files.slice(0, 1);
		},
		"files.save": async ({ name, data, type }) => {
			platform.saved.push({
				name,
				type: type ?? "application/octet-stream",
				data: await toArrayBuffer(data),
			});
			return { saved: true };
		},
		...scratchHandlers(platform, options.scratchQuota ?? 50 * 1024 * 1024),
		"ui.toast": (request) => {
			platform.toasts.push(request);
			return null;
		},
		"ui.dialog": (request) => {
			platform.dialogs.push(request);
			return { confirmed: (options.answerDialog ?? (() => true))(request) };
		},
		"telemetry.event": (event) => {
			platform.events.push(event);
			return null;
		},
		...createServiceHandlers(platform),
	};
}

function pickServiceState(options: FakePlatformOptions): Partial<ServiceState> {
	const keys = ["user", "entitlements", "cloud", "renderJobs", "pickCloudFile"] as const;
	return Object.fromEntries(
		keys.filter((key) => options[key] !== undefined).map((key) => [key, options[key]]),
	);
}

/** An in-memory shell for unit tests. Applies the same capability and parameter checks as the shell. */
export function createFakePlatform(options: FakePlatformOptions = {}): FakePlatform {
	const capabilities = options.capabilities ?? [...CAPABILITIES];
	const listeners = new Map<string, Set<(data: never) => void>>();
	const tell = (name: keyof EventMap, data: unknown) => {
		for (const listener of listeners.get(name) ?? []) listener(structuredClone(data) as never);
	};
	const queue: OpenedFile[][] = [];
	const platform = {
		...createServiceState(pickServiceState(options)),
		queueFiles: (...files: OpenedFile[]) => queue.push(files),
		setTheme: (theme: Theme) => tell("ui.theme.changed", theme),
		setLanguage: (language: string) => tell("ui.language.changed", language),
		saved: [],
		toasts: [],
		dialogs: [],
		events: [],
		scratch: new Map(),
		calls: [],
	} as unknown as FakePlatform;

	const dispatch = createDispatcher({
		capabilities,
		telemetryEvents: options.telemetryEvents ?? "any",
		handlers: platformHandlers(platform, options, queue),
	});
	const transport: Transport = {
		async request(method, params) {
			const copy = structuredClone(params);
			platform.calls.push({ method, params: copy });
			const outcome = await dispatch(method, copy);
			if (!outcome.ok) throw SuiteError.fromWire(outcome.error);
			return structuredClone(outcome.result) as never;
		},
		on(name, listener) {
			const typed = listener as (data: never) => void;
			const named = listeners.get(name) ?? new Set();
			listeners.set(name, named.add(typed));
			return () => named.delete(typed);
		},
	};

	const theme = capabilities.includes("ui.theme") ? (options.theme ?? themeFor("light")) : null;
	platform.suite = createSuite(transport, {
		type: "ready",
		version: PROTOCOL_VERSION,
		toolId: options.toolId ?? "test-tool",
		capabilities,
		theme,
		language: options.language ?? "en",
	});
	return platform;
}
