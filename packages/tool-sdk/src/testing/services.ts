import { toArrayBuffer } from "../binary.ts";
import type { Handlers } from "../dispatch.ts";
import { SuiteError } from "../errors.ts";
import type { CloudFile, OpenedCloudFile, RenderJob, User } from "../types.ts";

export type ServiceMethods =
	| "user.current"
	| "entitlements.check"
	| "cloud.list"
	| "cloud.open"
	| "cloud.save"
	| "render.submit";

export interface ServiceState {
	user: User | null;
	entitlements: Set<string>;
	cloud: Map<string, OpenedCloudFile>;
	renderJobs: RenderJob[];
	/** Chooses a file when cloud.open is called without an id. Returns null to cancel. */
	pickCloudFile: (files: CloudFile[]) => string | null;
}

export const TEST_USER: User = { id: "user-test", displayName: "Test User", plan: "free" };

export function createServiceState(overrides: Partial<ServiceState> = {}): ServiceState {
	return {
		user: TEST_USER,
		entitlements: new Set(),
		cloud: new Map(),
		renderJobs: [],
		pickCloudFile: (files) => files[0]?.id ?? null,
		...overrides,
	};
}

function metadata(file: OpenedCloudFile): CloudFile {
	const { data: _data, ...rest } = file;
	return rest;
}

function matches(file: CloudFile, accept: string[] | undefined): boolean {
	if (accept === undefined || accept.length === 0) return true;
	return accept.some((entry) =>
		entry.startsWith(".")
			? file.name.toLowerCase().endsWith(entry.toLowerCase())
			: file.type === entry,
	);
}

/** In-memory accounts, cloud storage, entitlements and render queue. */
export function createServiceHandlers(state: ServiceState): Pick<Handlers, ServiceMethods> {
	let nextId = state.cloud.size + 1;
	return {
		"user.current": () => state.user,
		"entitlements.check": ({ feature }) => ({ allowed: state.entitlements.has(feature) }),
		"cloud.list": ({ accept }) =>
			[...state.cloud.values()].map(metadata).filter((file) => matches(file, accept)),
		"cloud.open": ({ id }) => {
			const chosen = id ?? state.pickCloudFile([...state.cloud.values()].map(metadata));
			if (chosen === null) return null;
			const file = state.cloud.get(chosen);
			if (file === undefined) throw new SuiteError("NOT_FOUND", `No cloud file "${chosen}"`);
			return file;
		},
		"cloud.save": async ({ name, data, type, id }) => {
			if (id !== undefined && !state.cloud.has(id))
				throw new SuiteError("NOT_FOUND", `No cloud file "${id}"`);
			const fileId = id ?? `cloud-${nextId++}`;
			const bytes = await toArrayBuffer(data);
			state.cloud.set(fileId, {
				id: fileId,
				name,
				type: type ?? "application/octet-stream",
				size: bytes.byteLength,
				modifiedAt: Date.now(),
				data: bytes,
			});
			return { id: fileId };
		},
		"render.submit": (job) => {
			state.renderJobs.push(job);
			return { jobId: `render-${state.renderJobs.length}` };
		},
	};
}
