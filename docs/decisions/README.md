# Decisions

Each record states the context, the decision and its consequences. The table in [PLAN.md section 17](../../PLAN.md#17-decisions) summarises them.

| Record | Decision |
|---|---|
| [D1](0001-where-code-runs.md) | Where code runs |
| [D2](0002-sealing-submissions.md) | Sealing submissions |
| [D3](0003-consensus.md) | Consensus |
| [D4](0004-human-review.md) | Human review |
| [D5](0005-licence.md) | Licence |
| [D6](0006-stack.md) | Stack |
| [D7](0007-how-work-is-chosen.md) | How work is chosen |
| [D8](0008-comparing-contributions.md) | Comparing contributions |
| [D9](0009-verifying-features.md) | Verifying features |
| [D10](0010-merges-per-round.md) | Merges per round |
| [D11](0011-rewards-and-merging.md) | Rewards and merging |
| [D12](0012-copies.md) | Copies |
| [D13](0013-bugs.md) | Bugs |
| [D14](0014-code-structure-and-platform.md) | Code structure and platform |
| [D15](0015-dependencies.md) | Dependencies |
| [D16](0016-repositories.md) | Repositories |
| [D17](0017-tool-network-access.md) | Tool network access |
| [D18](0018-scratch-storage-backend.md) | Scratch storage backend |
| [D19](0019-dependency-references.md) | Dependency references |
| [D20](0020-harness-sandbox.md) | Harness sandbox |
| [D21](0021-benchmark-definitions.md) | Benchmark definitions |
| [D22](0022-model-interface.md) | Model interface |
| [D23](0023-ratchet-metrics.md) | Ratchet metrics |
| [D24](0024-shared-fixtures.md) | Shared fixtures |
| [D25](0025-commitment-format.md) | Commitment format |
| [D26](0026-coordinator-storage.md) | Coordinator storage |
| [D27](0027-loop-tests.md) | Loop tests with scripted evidence |
| [D28](0028-hosting-and-releases.md) | Hosting and releases |
| [D29](0029-harness-in-containers.md) | The harness inside service containers |
| [D30](0030-release-uploads.md) | Release uploads |
| [D31](0031-platform-and-development.md) | Platform and development side |
| [D32](0032-bugs-in-the-spec.md) | Bugs in the spec |
| [D33](0033-signed-image-updates.md) | Signed image updates |
| [D34](0034-audit-reports-to-the-owner.md) | Audit findings go to the owner. Replaced by D66 |
| [D35](0035-passkey-accounts.md) | Passkey accounts in our own Worker (other ways to sign in added by D60; passkeys removed by D74) |
| [D36](0036-serverless-postgres.md) | Neon Postgres through Hyperdrive |
| [D37](0037-recovery-codes.md) | Recovery codes, no email. Replaced by D74 |
| [D38](0038-analytics-engine.md) | Analytics in Workers Analytics Engine |
| [D39](0039-tool-styling-guidelines.md) | Tool styling guidelines enforced by checks |
| [D40](0040-landing-catalog-and-app-tiles.md) | Landing page, app catalog and generated app tiles |
| [D41](0041-accounts-in-the-harness.md) | Accounts in the harness, on PostgreSQL in the sandbox image |
| [D42](0042-development-sim.md) | A deterministic development sim beside the subnet |
| [D43](0043-features-count-when-complete.md) | A feature counts only when all its criteria are met |
| [D44](0044-tools-are-one-application.md) | A tool is one application: an interface spec, a frame and shared state |
| [D45](0045-claims-change-any-tool-code.md) | A claim may change any of the tool's code |
| [D46](0046-rust-benchmarks-count-fuel.md) | Rust benchmarks count fuel |
| [D47](0047-priority-groups-and-dependencies.md) | Features in priority groups, with dependencies |
| [D48](0048-openware-stylesheet.md) | An Openware stylesheet that tools inherit and override |
| [D49](0049-native-tools.md) | Native tools in Rust and egui, tested through the accessibility tree |
| [D50](0050-validation-runs-code.md) | Validation runs code tests; the winner check runs the browser, with penalties by severity |
| [D51](0051-desktop-downloads.md) | Desktop tools are packaged for Windows and Linux and downloaded from the platform |
| [D52](0052-versions-and-in-app-updates.md) | Every tool has a version and a list of what is new; native tools update from inside, with signed downloads |
| [D53](0053-native-controls.md) | Native tools build their interface from one owner-written set of controls, proven with the interface check's own code |
| [D54](0054-tools-for-agents.md) | Every tool has a command line and an MCP server over its headless session, from owner code and a description written from the spec |
| [D55](0055-languages.md) | Every tool is in every language of Openware: catalogs miners write, shown by owner code, with specs and checks in English and a pseudo-language that proves the text is the catalog's |
| [D56](0056-openware-app.md) | The Openware app, a desktop program of the owner's, installs, opens, updates and removes every desktop app, from a release entry and a catalog address of its own, and installs only signed downloads (its window is the site's since D75) |
| [D57](0057-dark-shell-and-similar-search.md) | The shell and the Openware app are dark only, with a new look and palette; the shell gets a tab bar on phones and quick search; both find apps by the well-known programs for the same work |
| [D58](0058-public-subnet-validates-with-code.md) | The public subnet validates with the same code tests: a submission claims nothing, no model takes part, and the coordinator runs the winner check and records its penalty in the ledger |
| [D59](0059-direct-merges.md) | The owner's own work merges without a round: a direct miner in the sim, direct work in the agent miner and the owner merge on the public subnet, each checked only for scope and for building |
| [D60](0060-email-password-google-sign-in.md) | Google and email with a password sign in beside passkeys, in our own Worker: verified addresses, scrypt hashes, emailed codes through Cloudflare Email Sending, each way offered only when its credentials are set |
| [D61](0061-openware-app-sign-in.md) | The Openware app signs in through the browser, optionally and for itself only: the browser hands a single-use code to the app on the same computer, and the app's session is a kind of its own (used for the whole site since D75) |
| [D62](0062-desktop-windows-for-browser-apps.md) | A browser app has a desktop version that works without a connection: its own signed download, one owner program with the shell and the app inside it, shown in the system's web engine, with accounts through the program when there is a connection |
| [D63](0063-files-between-apps-on-the-computer.md) | A file goes from one installed app to another: apps declare the files they open, the Openware app records each installed app, and the platform's code sends a file by starting the other app with it; an app hears at once that a file waits for it |
| [D64](0064-product-name-openware.md) | The product is named Openware, on `openware.app`: every shown name and every identifier in code carries the name |
| [D65](0065-audit-model-on-the-owner-page.md) | The audit model is set on the owner page, in the OpenAI-compatible or the Anthropic style, checked with one request before it is saved, and kept in a file only the coordinator reads, out of the database backups |
| [D66](0066-ai-security-review-in-the-owner-checks.md) | The AI security review is the last step of the winner check, where a high or critical finding blocks the merge and costs the high penalty, and it reviews each changed tool before production, where a finding holds that tool back. Replaces D34 |
| [D67](0067-checks-hold-against-cheating-and-escape.md) | The checks hold against cheating and escape: browser sessions run apart from the tests under Node's permission model, seeded inputs with a fresh-seed rerun in the winner check, Clippy bans program starts in tools, the native winner check records connections and program starts, the AI review reads whole files and cannot be stalled, and dev sim checks write only their own folders |
| [D68](0068-dev-sim-has-one-site.md) | The dev sim has one site, dev.openware.app, which always shows staging: each publish is promoted at once, the sim keeps no production branch, and the bigger test is a full test the owner runs on demand that changes nothing |
| [D69](0069-native-tools-in-the-browser.md) | Native tools reach files, sound, settings and background work through the platform's crate, which has a desktop and a browser side, so one tool runs in both; it also mirrors a tool's controls into the page for screen readers and tests |
| [D70](0070-printing.md) | An app prints through Openware: the capability `files.print` takes a PDF, which the browser's own viewer prints, or pictures of its pages where a page cannot use the viewer |
| [D71](0071-fonts-and-dictionaries-for-documents.md) | Document apps take fonts, spelling and hyphenation from one platform package, `@openware/typesetting`, which works in the browser, in headless sessions and in `agent.mjs`; builds are uploaded file by file, without a size limit |
| [D72](0072-an-assistant-that-works-in-the-apps.md) | An assistant answers questions and works in the person's open apps through the commands every app has, paid for by the platform within each account's monthly credits (D73); the site opens on it, with one sidebar beside every page and app |
| [D73](0073-monthly-credits.md) | AI features use one pool of monthly credits for each account, charged by what the model cost; the owner sets the credits of the Free and the Openware plan |
| [D74](0074-accounts-without-passkeys.md) | Accounts sign in with Google or email and a password only; passkeys and recovery codes are gone, and every account has a verified address |
| [D75](0075-the-openware-app-is-a-launcher.md) | The Openware app is a launcher: it installs apps, starts them in their own windows, and its assistant works there; one sign-in serves every installed app |
| [D76](0076-mutation-testing-the-validation-tests.md) | The validation tests are measured with small bugs: a tester the owner runs on demand puts one at a time into a working tool, runs the tests that reach it, and reports the bugs that no test notices |
| [D77](0077-damaged-files-in-the-winner-check.md) | Before a winner merges, its tool is given damaged copies of the fixtures, made from a seed with damage that knows each format, and has to answer and keep working within a memory limit; the full test does the same with a new seed each time |
| [D78](0078-speed-of-commands.md) | A command that gets at least 1.25 times faster in the validation and speed tests adds value, and one that gets twice as slow is only reported; measured in processor time and confirmed by repeated runs |
| [D79](0079-free-uploads-within-limits.md) | Uploads are free: a miner has one submission per project, the newest, submits to a few projects a round, and a project takes 30 miners a round |
| [D80](0080-apps-on-phones.md) | Every feature of a browser app works on a phone: the stylesheet and the SDK turn menus, toolbars, dialogs and a long press into what a phone needs |
| [D81](0081-drawn-app-icons.md) | Each app has an icon the owner draws, a comic tile with one object on it, in place of two letters |
| [D82](0082-automatic-updates.md) | The Openware app and the desktop versions of browser apps install newer versions in the background, for the next start, unless the person turns it off |
| [D83](0083-user-files-on-hippius.md) | User files are on Hippius, encrypted with a key Openware holds. Accounts can be downloaded and deleted |
| [D84](0084-cloud-files-in-every-app.md) | Every app opens from the cloud and saves to it, as the shell asks where; files are in folders |
| [D85](0085-documents-with-their-files.md) | Documents are saved with the files in them, each sent once, and of the rest only what changed |
| [D86](0086-sharing-documents.md) | A document is shared by inviting addresses or by a link, to view; a viewer can save a copy of their own |
| [D87](0087-working-together.md) | People who can edit a shared document work on it at the same time, through a live room for each document; the SDK merges their changes in the app |
| [D88](0088-only-real-products.md) | The browser audio editor is deleted; the Example and the PDF toolkit are practice apps in `tests/`, on no site; Slides and Press have half of the emission each |
| [D89](0089-recording-through-openware.md) | Apps record from a microphone through the shell, which asks the person and shows it; an app's own frame gets no microphone |
| [D90](0090-ai-apps-in-open-documents.md) | A person's own AI app, such as Claude Code, works in the documents they have open, through one MCP server and their account |
| [D91](0091-tested-by-claim.md) | Submissions name the score their miner's check gave; a round tests from the highest down and stops when nothing left can win; an anti-cheat blacklists miners who keep claiming too much |
| [D92](0092-winners-checked-by-change.md) | A winner is checked for what it changed, and everything once a day |
| [D93](0093-rounds-follow-testing.md) | A round takes submissions for an hour; the next opens once its testing and merging are nearly done, which always finish |
| [D94](0094-the-testnets-own-addresses.md) | The testnet has its own addresses, storage and accounts beside openware.app, which mainnet takes |
| [D95](0095-one-pool-pays-for-every-project.md) | One pool pays for every project by what merged work is worth, which fades by half in three days; every round starts fresh |
| [D96](0096-the-assistant-knows-the-document.md) | The assistant gets the document in words and the everyday commands with each request, and what each run changed |
