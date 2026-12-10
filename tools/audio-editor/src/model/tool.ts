import { createSignal } from "solid-js";
import type { Track } from "./project.ts";

export type ToolName = "select" | "envelope" | "draw" | "multi";
/** What pressing a waveform does with a tool. */
export type Press = (event: PointerEvent, track: Track, select: Press) => void;

export const [chosenTool, chooseTool] = createSignal<ToolName>("select");
export const toolPresses = new Map<ToolName, Press>();
