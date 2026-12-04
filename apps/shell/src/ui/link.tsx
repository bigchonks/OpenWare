import { type JSX, splitProps } from "solid-js";
import { router } from "../router.ts";
import { windowHref } from "../services/window-program.ts";

type AnchorProps = Omit<JSX.AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick">;

/**
 * An in-app link: plain left clicks navigate without a page load; other clicks behave as usual.
 * In a desktop window a link to another page carries that page's address on the website.
 */
export function Link(props: AnchorProps & { href: string; current?: boolean }) {
	const [own, rest] = splitProps(props, ["href", "current", "children"]);
	function follow(event: MouseEvent): void {
		if (
			event.defaultPrevented ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		)
			return;
		event.preventDefault();
		router.navigate(own.href);
	}
	return (
		<a
			{...rest}
			href={windowHref(own.href)}
			aria-current={own.current === true ? "page" : rest["aria-current"]}
			onClick={follow}
		>
			{own.children}
		</a>
	);
}
