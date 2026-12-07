# Agent Note: Embedded Agent Chat uses the official renderer

Status: implemented

English | [中文](2026-12-07-embedded-agent-chat-renderer-ownership.zh.md)

## Problem

A business panel needs the official Conversation for the Session it selects. The renderer grants its Session Provider and Component Factory render function at registration sites. Borrowing a panel's standard props would give every caller responsibility for renderer setup and bind the embed to that caller's registration.

## Decision

The [Runtime](../../../../packages/experimental/embedded-agent-chat/src/client/runtime.tsx) registers a contribution to `shell.overlay`, then renders the official Conversation through a Session-scoped child slot. Portals project the renderer-owned subtree into the panel without changing its React context. Cordis owns the contribution. A dependency change invalidates the generation and releases the component's reference before consumers start work with the replacement.

The embedded component owns display and Session retention. A send captures that ownership until dispatch and returns the Host receipt afterward. DSH owns the Composer, including drafts and local submission echoes. Main Conversation visibility and the ordering of embedded outlets determine which embedded editor can mount.

## Alternatives considered

Passing standard renderer props through the business panel would tie reusable chat surfaces to that panel’s registration. A separate React root would require reconstructing the application’s renderer context.

## Consequences

A dependency generation can end while a panel stays mounted. The panel keeps its display intent and can reacquire the selected Session when the renderer returns.

## Testing

The [compatibility smoke](../../../../packages/experimental/embedded-agent-chat/tests/compat-smoke.mjs) opens the installed DSH Web profile and observes the real Composer and draft handoff. The [lifecycle tests](../../../../packages/experimental/embedded-agent-chat/tests/session.client.spec.tsx) control readiness and receipt settlement to exercise the ownership boundary.
