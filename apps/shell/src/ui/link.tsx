import type { JSX } from "solid-js";
import { router } from "../router.ts";

export function Link(props: { href: string; class?: string; children: JSX.Element }) {
	function follow(event: MouseEvent): void {
		if (
			event.defaultPrevented ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey
		)
			return;
		event.preventDefault();
		router.navigate(props.href);
	}
	return (
		<a href={props.href} class={props.class} onClick={follow}>
			{props.children}
		</a>
	);
}
