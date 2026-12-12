# Agent Note: Renderer ownership for embedded Chat

Status: implemented

English | [中文](2026-12-12-embedded-agent-chat.zh.md)

## Problem

A workspace can host an editor without owning a Session-scoped slot. The renderer authorizes child dispatch at a specific registration, and the default Conversation follows the main tab for that Session.

## Decision

The [public Client plugin](../../../../packages/experimental/embedded-agent-chat/README.md) supplies a Provider and view from the same Cordis instance. An additive shell overlay declares a Session child and portals its output into the view. That child selects Chat through the official Conversation factory's local views slot.

## Alternatives considered

Forwarding a workspace registration's render functions requires every workspace to own a suitable declaration. An independent React root loses the renderer's scope. Sharing a module-level runtime conflates installations and cannot track Cordis replacement.

## Consequences

Replacing a conversation service withdraws the old portals and references while preserving panel layout. The panel's optional locale binding updates only its text. Both private registrations read that text from the panel so the renderer can mount them without a locale namespace. The plugin needs the shell overlay and the official Chat contribution. [Browser coverage](../../../../apps/web/tests/embedded-agent-chat.e2e.ts) exercises independent bundles with the main view on Trajectory.
