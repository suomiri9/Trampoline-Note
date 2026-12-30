---
name: Production public origin
description: Canonical origin requirement for production callbacks and generated public links.
---

Use `https://trampoline-note.onrender.com` as the canonical production origin for OAuth callbacks, password reset links and the Claude connector link.

**Why:** The owner is letting the trampolinenote.com domain lapse (Dec 2026). External OAuth clients (WHOOP) match the redirect URL exactly, so it must be registered for this origin.

**How to apply:** Keep `APP_BASE_URL` (render.yaml / Render Environment tab) pinned to this origin. `app.ts` redirects page loads on the old domain here while it still resolves.
