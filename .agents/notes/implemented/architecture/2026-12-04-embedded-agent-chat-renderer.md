# Agent Note: Renderer ownership for embedded chat

Status: implemented

English | [中文](2026-12-04-embedded-agent-chat-renderer.zh.md)

## Problem

A business view needs to embed an existing Session's conversation without depending on the registration that supplies the main conversation panel. The renderer associates Session scope and factory calls with registered components, and the official Composer attaches one Lexical editor root per Session.

## Decision

[Embedded Agent Chat](../../../../packages/experimental/embedded-agent-chat/README.md) owns a Cordis contribution to `shell.overlay`. Its declared Session child supplies the official scope, and a React portal places the occurrence inside the business component. The runtime's requests order determines which embedded occurrence presents the Composer. Each business component owns its own reference and its pending sends.

## Alternatives considered

**Passing a main-panel renderer callback.** A caller that is outside the main panel cannot obtain its registration, and tying its callbacks to the main panel makes unrelated panel transitions terminate the embedded editor.

**Creating another React root.** A second root would require assembling a renderer and its scope providers again. The existing renderer already supplies both within the application's tree.

## Consequences

The embedding package uses the installed renderer and compatible Session scope. Hiding a view hands off the Composer while the retained Session keeps its draft. The release smoke exercises this exchange in a Web profile running the published DSH 0.2.2-rc.5 CLI.
