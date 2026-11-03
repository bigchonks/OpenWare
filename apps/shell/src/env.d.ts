/// <reference types="vite/client" />

declare module "virtual:suite-registry" {
	import type { Capability } from "@suite/tool-sdk";

	export interface RegisteredTool {
		id: string;
		name: string;
		description: string;
		project: string;
		capabilities: Capability[];
		telemetryEvents: string[];
	}

	const tools: RegisteredTool[];
	export default tools;
}

interface ImportMetaEnv {
	readonly VITE_TOOLS_ORIGIN: string;
}
