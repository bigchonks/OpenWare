import { SuiteError } from "./errors.ts";
import type { Capability, ReadyMessage } from "./protocol.ts";
import type { Transport } from "./transport.ts";
import type {
	BinaryData,
	CloudFile,
	CloudListOptions,
	CloudSaveRequest,
	DialogRequest,
	JsonValue,
	OpenedCloudFile,
	OpenedFile,
	OpenOptions,
	SaveRequest,
	ScratchEntry,
	ScratchUsage,
	TelemetryProps,
	Theme,
	ToastKind,
	User,
} from "./types.ts";

export interface Suite {
	readonly toolId: string;
	readonly capabilities: readonly Capability[];
	has(capability: Capability): boolean;
	files: {
		open(options?: OpenOptions): Promise<OpenedFile[]>;
		save(request: SaveRequest): Promise<boolean>;
	};
	scratch: {
		read(path: string): Promise<ArrayBuffer | null>;
		write(path: string, data: BinaryData): Promise<void>;
		delete(path: string): Promise<void>;
		list(): Promise<ScratchEntry[]>;
		usage(): Promise<ScratchUsage>;
	};
	ui: {
		theme(): Theme;
		onThemeChange(listener: (theme: Theme) => void): () => void;
		/** The code of the language the shell is shown in, such as `pt-BR`. A tool whose text comes
		 * from `createText` follows it without asking. */
		language(): string;
		onLanguageChange(listener: (language: string) => void): () => void;
		toast(message: string, kind?: ToastKind): Promise<void>;
		dialog(request: DialogRequest): Promise<boolean>;
	};
	telemetry: {
		event(name: string, props?: TelemetryProps): Promise<void>;
	};
	user: {
		current(): Promise<User | null>;
	};
	entitlements: {
		check(feature: string): Promise<boolean>;
	};
	cloud: {
		list(options?: CloudListOptions): Promise<CloudFile[]>;
		open(id?: string): Promise<OpenedCloudFile | null>;
		save(request: CloudSaveRequest): Promise<string>;
	};
	render: {
		submit(kind: string, input: BinaryData, options?: Record<string, JsonValue>): Promise<string>;
	};
}

const nothing = (): void => {};

function filesApi(transport: Transport): Suite["files"] {
	return {
		open: (options = {}) => transport.request("files.open", options),
		save: async (request) => (await transport.request("files.save", request)).saved,
	};
}

function scratchApi(transport: Transport): Suite["scratch"] {
	return {
		read: (path) => transport.request("storage.scratch.read", { path }),
		write: (path, data) => transport.request("storage.scratch.write", { path, data }).then(nothing),
		delete: (path) => transport.request("storage.scratch.delete", { path }).then(nothing),
		list: () => transport.request("storage.scratch.list", null),
		usage: () => transport.request("storage.scratch.usage", null),
	};
}

function uiApi(transport: Transport, ready: ReadyMessage): Suite["ui"] {
	let theme = ready.theme;
	let language = ready.language;
	transport.on("ui.language.changed", (next) => {
		language = next;
	});
	transport.on("ui.theme.changed", (next) => {
		theme = next;
	});
	return {
		theme: () => {
			if (theme === null) throw new SuiteError("CAPABILITY_DENIED", "ui.theme is not declared");
			return theme;
		},
		onThemeChange: (listener) => transport.on("ui.theme.changed", listener),
		language: () => language,
		onLanguageChange: (listener) => transport.on("ui.language.changed", listener),
		toast: (message, kind) =>
			transport
				.request("ui.toast", kind === undefined ? { message } : { message, kind })
				.then(nothing),
		dialog: async (request) => (await transport.request("ui.dialog", request)).confirmed,
	};
}

function cloudApi(transport: Transport): Suite["cloud"] {
	return {
		list: (options = {}) => transport.request("cloud.list", options),
		open: (id) => transport.request("cloud.open", id === undefined ? {} : { id }),
		save: async (request) => (await transport.request("cloud.save", request)).id,
	};
}

function renderApi(transport: Transport): Suite["render"] {
	return {
		submit: async (kind, input, options) => {
			const params = options === undefined ? { kind, input } : { kind, input, options };
			return (await transport.request("render.submit", params)).jobId;
		},
	};
}

export function createSuite(transport: Transport, ready: ReadyMessage): Suite {
	const granted = new Set(ready.capabilities);
	return {
		toolId: ready.toolId,
		capabilities: [...ready.capabilities],
		has: (capability) => granted.has(capability),
		files: filesApi(transport),
		scratch: scratchApi(transport),
		ui: uiApi(transport, ready),
		telemetry: {
			event: (name, props) =>
				transport
					.request("telemetry.event", props === undefined ? { name } : { name, props })
					.then(nothing),
		},
		user: { current: () => transport.request("user.current", null) },
		entitlements: {
			check: async (feature) =>
				(await transport.request("entitlements.check", { feature })).allowed,
		},
		cloud: cloudApi(transport),
		render: renderApi(transport),
	};
}
