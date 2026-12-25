import { createSignal } from "solid-js";

/** The ids of the sections that the thumbnail pane shows without their slides. No file keeps them. */
const [collapsedSections, setCollapsedSections] = createSignal<ReadonlySet<string>>(new Set());

export { collapsedSections, setCollapsedSections };
