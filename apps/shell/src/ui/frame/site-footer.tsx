import { Show } from "solid-js";
import { releases } from "../../releases.ts";
import { Link } from "../link.tsx";
import { Logo } from "../logo.tsx";

const LINKS: [href: string, label: string][] = [
	["/apps", "Apps"],
	["/files", "Files"],
	["/settings", "Settings"],
	["/account", "Account"],
];

/** The footer on every page except the app workspace. */
export function SiteFooter() {
	return (
		<footer class="site-footer">
			<div class="container site-footer__main">
				<div class="site-footer__about">
					<span class="brand">
						<Logo size={20} />
						Openware
					</span>
					<p>Browser apps for everyday work with files.</p>
				</div>
				<nav aria-label="Footer">
					<ul class="site-footer__links">
						{LINKS.map(([href, label]) => (
							<li>
								<Link href={href}>{label}</Link>
							</li>
						))}
					</ul>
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
