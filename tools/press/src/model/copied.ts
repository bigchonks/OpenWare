import { createSignal } from "solid-js";

/** The text cut or copied last, which Paste of the text's menu types: a page may not read the clipboard itself. */
const [copied, setCopied] = createSignal("");

export { copied, setCopied };
