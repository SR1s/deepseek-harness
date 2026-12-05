# Agent Note: Session scope for embedded Conversation

Status: implemented

English | [中文](2026-12-05-embedded-conversation-scopes.zh.md)

## Problem

A business view has a Session ID and a React container. The Conversation Factory requires a renderer-owned Session scope, and the official Composer uses one editor for each live Client Session.

## Decision

[Embedded Agent Chat](../../../../packages/experimental/embedded-agent-chat/README.md) registers a private Session child of its `shell.overlay` entry for each Cordis installation. The renderer authorizes the official Session area in that child. A portal places its Conversation in the business container. Separate runtime scopes use separate registrations even when they have the same shell registry. Embedded views arbitrate the editor by the actual Client Session binding, which is the identity where same-Session scopes overlap.

## Alternatives considered

**Use the business panel's renderer functions.** Authorization would depend on the panel's registration and would prevent embedding in React views outside that registration.

**Assemble a second renderer root.** A second root would have to maintain its own scope and provider tree. The existing shell registration supplies the required seats within the current React tree.

## Consequences

Composer ownership and Session reference ownership have different lifetimes. Opening the full Conversation first unmounts the embedded editor. Workspace navigation then takes its own reference before the embedded reference is released, preserving drafts on the existing binding.
