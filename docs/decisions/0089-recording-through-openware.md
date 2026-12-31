# D89: Apps record through Openware

Status: accepted.

## Context

Openware told the browser that no page may use the microphone, a rule from before any app needed one. The desktop audio editor could therefore not record in a browser, and the browser audio editor's spec left recording out. An audio editor without recording lacks a main feature.

## Options considered

- **Give the app's frame the microphone.** Little code, and one browser permission covers all apps: each one could then listen without Openware knowing. The frames are sandboxed without an origin of their own, which browsers treat differently when they ask.
- **The shell records and sends the sound to the app.** More code on our side. The shell decides which app may record, shows it and ends it.

## Decision

The shell records, for apps with the capability `audio.record`.

- The permission of the browser belongs to openware.app. Once it is given, the shell asks the person about each further app.
- A red microphone in the bar names the app for as long as it records, and an app that is not on screen cannot start.
- The frame's own permission stays off, so an app without the capability has no way to a microphone.
- The library for desktop apps, `openware_native::audio`, records this way in a browser, so an app has one code for both.

## Consequences

- An app hears the sound about a fortieth of a second after the microphone. Latency compensation in the audio editor's Preferences corrects a recording made along with other tracks.
- Playwright has no microphone for WebKit, so our tests record in Chromium and Firefox only.
- The desktop version of a browser app has no microphone yet. No browser app that records is offered for download.
