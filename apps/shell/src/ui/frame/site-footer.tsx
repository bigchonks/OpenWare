import { For, Show } from "solid-js";
import { releases } from "../../releases.ts";
import { Link } from "../link.tsx";
import { Logo } from "../logo.tsx";
import { OPENWARE_PAGE } from "../openware-download.tsx";

const COLUMNS: { title: string; links: [href: string, label: string][] }[] = [
	{
		title: "Product",
		links: [
			["/apps", "Apps"],
			[OPENWARE_PAGE, "Desktop app"],
			["/files", "Files"],
		],
	},
	{
		title: "Account",
		links: [
			["/account", "Account"],
			["/settings", "Settings"],
		],
	},
];

/** The footer on every page except the app workspace. */
export function SiteFooter() {
	return (
		<footer class="site-footer">
			<div class="container site-footer__main">
				<div class="site-footer__about">
					<span class="brand">
						<Logo size={22} />
						Openware
					</span>
					<p>Apps for every file, in the browser and on the desktop.</p>
				</div>
				<nav class="site-footer__columns" aria-label="Footer">
					<For each={COLUMNS}>
						{(column) => (
							<div class="site-footer__column">
								<h2 class="site-footer__title">{column.title}</h2>
								<ul class="site-footer__links">
									<For each={column.links}>
										{([href, label]) => (
											<li>
												<Link href={href}>{label}</Link>
											</li>
										)}
									</For>
								</ul>
							</div>
						)}
					</For>
				</nav>
			</div>
			<Show when={releases.release()}>
				{(release) => (
					<div class="container">
						<div class="site-footer__meta">
							<p>
								Release <code>{release().id}</code>
							</p>
						</div>
					</div>
				)}
			</Show>
		</footer>
	);
}
