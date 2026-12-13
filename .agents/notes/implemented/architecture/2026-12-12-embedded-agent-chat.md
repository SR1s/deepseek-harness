# Agent Note: Renderer ownership for embedded Chat

Status: implemented

English | [中文](2026-12-12-embedded-agent-chat.zh.md)

## Problem

A workspace can host an editor without owning a Session-scoped slot. The renderer authorizes child dispatch at a specific registration, and the default Conversation follows the main tab for that Session.

## Decision

Each call to `apply` creates one `AgentChatView` that closes over the installation’s store. Workspaces get this component from `ctx.embeddedAgentChat`. Each panel subscribes to snapshots independently. Replacing the runtime updates the snapshot and preserves component identity.

The [Client plugin](../../../../packages/experimental/embedded-agent-chat/README.md) registers a bridge in `shell.overlay` that declares a Session child and renders no UI. While mounted, it shares its `SessionProvider` and authorized `renderSlot` through the installation’s Runtime. The panel binds its Session reference and renders the child in the workspace. The child selects Chat through the official Conversation factory’s local views slot.

## Alternatives considered

A portal preserves the shell’s renderer context across React roots but requires tracking each panel’s DOM destination and routes React events through the shell. Wrapping every workspace registration would tie business plugins to renderer setup. The bridge keeps that setup in the public plugin and lets the workspace receive Composer events.

## Consequences

The workspace must be inside the DSH renderer’s React tree. Losing the bridge or its registration withdraws the renderer and releases the reference. An open panel reconnects when a replacement mounts, retaining its layout. Optional locale changes update panel text without replacing the editor. [Lifecycle tests](../../../../packages/experimental/embedded-agent-chat/tests/session.client.spec.tsx) cover replacement and event propagation. [Browser coverage](../../../../apps/web/tests/embedded-agent-chat.e2e.ts) exercises independent bundles with the main view on Trajectory.
