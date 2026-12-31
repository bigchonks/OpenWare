# D69: Native tools reach the computer through the platform, and run in the browser

Status: accepted. Extends [D49](0049-native-tools.md), [D51](0051-desktop-downloads.md) and [D53](0053-native-controls.md).

## Context

A native tool calls the computer itself: `rfd` for file dialogs, `std::fs` for files, `cpal` for sound. Each tool solves these again, the owner reviews each version, and none of that code can run in a browser. The owner wants native tools to run in a browser too, from the same code, and wants one place to fix and to review what a tool can reach.

egui, cpal and the pure Rust crates of the native audio editor compile for `wasm32-unknown-unknown` unchanged. Its four C crates (minimp3, opus, mp3lame-encoder, vorbis_rs) do not without a C compiler for WebAssembly. eframe's web backend drops the accessibility tree.

## Decision

- **One library between a tool and the computer.** `openware-native` gains the parts below. Each has a desktop and a browser implementation behind one interface, so a tool's code is the same for both.

| Module | Gives a tool | Desktop | Browser |
|---|---|---|---|
| `app` | Starting the tool's window | eframe window | A canvas in the tool's page |
| `files` | Asking for files, saving files, as names and bytes | The system's file dialogs | Openware's `files.open` and `files.save` |
| `audio` | Playing to a device, recording from one | cpal | Web Audio through cpal; recording through Openware ([D89](0089-recording-through-openware.md)) |
| `clock` | The time | The system's clocks | The page's |
| `store` | Settings and work kept between runs | A folder of the tool's own | The tool's scratch storage |
| `task` | Long work that does not hold up the interface | A thread | Slices of work between frames |

- **Nothing waits.** A call that takes time returns a pending result, which the tool reads on a later frame. A browser page cannot block.
- **Work comes in steps.** A sandboxed tool page cannot share memory between threads, so a task is written as steps. A thread runs them one after another; a browser runs some in each frame.
- **Tools go through the library only.** The structure check refuses `rfd`, `cpal`, `std::fs` and `std::thread` in a native tool once it has moved over.
- **Every native tool compiles for the browser.** A check step builds it for `wasm32-unknown-unknown`. What a browser cannot do, such as hosting plug-ins, sits behind a feature the tool reports as unavailable.
- **The browser build is published with the downloads,** in the same release entry, with `browser: true`, as a browser tool's desktop version is.
- **Accessibility in the browser is the library's work.** It mirrors egui's accessibility tree into the page, so a screen reader and the owner's interface check find each control by role and name.
- **Updates, sending files to installed apps, the command line and the MCP server stay desktop only.** A page is always the newest version.

## What was built

1. The library compiles for the browser, with the desktop-only parts left out there.
2. `task`, `files`, `store` and `audio`, each with its tests, and `app`.
3. The accessibility mirror. The gallery example runs in a browser and passes the control checks there.
4. The browser build script, the tool page and publishing.
5. The check step and the structure rules, switched on for each project as it moves over.
6. The guides miners read.

## Consequences

The owner maintains more code, and a fault in it is a fault in every native tool. A desktop tool takes a fix when it is next built and installed. On the desktop the library is a rule our checks enforce, not a wall: the program still runs with the person's own permissions.

Heavy work is slower in a browser than on the desktop, and memory is limited to 4 GB.

The native audio editor needs its file, sound and settings code moved over once, and its C codecs built for WebAssembly or replaced.
