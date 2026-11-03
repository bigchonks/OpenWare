import tools, { type RegisteredTool } from "virtual:suite-registry";

export type { RegisteredTool };

export const TOOLS: readonly RegisteredTool[] = tools;

export function findTool(id: string): RegisteredTool | undefined {
	return TOOLS.find((tool) => tool.id === id);
}

export function toolOrigin(id: string): string {
	return import.meta.env.VITE_TOOLS_ORIGIN.replace("{tool}", id);
}
