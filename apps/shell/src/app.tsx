import { Match, Switch } from "solid-js";
import { findTool } from "./registry.ts";
import { router } from "./router.ts";
import { Home } from "./ui/home.tsx";
import { Link } from "./ui/link.tsx";
import { ModalHost } from "./ui/modal-host.tsx";
import { ThemeSwitch } from "./ui/theme-switch.tsx";
import { ToastRegion } from "./ui/toast-region.tsx";
import { ToolPage } from "./ui/tool-page.tsx";

function NotFound() {
	return (
		<section class="not-found">
			<h1>Page not found</h1>
			<Link href="/">Back to tools</Link>
		</section>
	);
}

export function App() {
	const tool = () => {
		const route = router.route();
		return route.name === "tool" ? findTool(route.id) : undefined;
	};
	return (
		<>
			<a class="skip-link" href="#content">
				Skip to content
			</a>
			<header class="shell-header">
				<Link href="/" class="shell-header__brand">
					Suite
				</Link>
				<ThemeSwitch />
			</header>
			<main id="content" class="shell-main">
				<Switch fallback={<NotFound />}>
					<Match when={router.route().name === "home"}>
						<Home />
					</Match>
					<Match when={tool()} keyed>
						{(found) => <ToolPage tool={found} />}
					</Match>
				</Switch>
			</main>
			<ToastRegion />
			<ModalHost />
		</>
	);
}
