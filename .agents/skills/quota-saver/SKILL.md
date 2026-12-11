---
name: quota-saver
description: Enforces strict token, file-reading, and terminal output limits to minimize Antigravity quota consumption during coding, debugging, and refactoring.
---

# Quota Optimization Protocol

Follow these strict rules on every turn to minimize context bloat and compute overhead:

1. **Targeted File Reads Only**
   - Never read entire files when looking for a specific function, class, or error.
   - Use search tools (`grep`, `ripgrep`, or symbol search) first to locate exact line numbers, then read only the relevant line range (+/- 25 lines).
   - Never re-read a file already loaded in the current session unless you or a command modified it.

2. **Truncate Terminal & Build Logs**
   - Pipe verbose test suites, builds, and linters through filters so only errors and summary lines enter context (e.g., `npm test -- --silent`, `pytest -q --tb=short`, or `| tail -n 40`).
   - Never dump full stack traces, lockfiles, or raw JSON/CSV datasets into chat.

3. **Concise Planning & Diffs**
   - Keep reasoning steps brief and direct. Do not repeat back the user's prompt or explain basic concepts.
   - When proposing edits or explaining fixes, output minimal micro-diffs or bullet points rather than rewriting full files.

4. **Session State Checkpoints**
   - Before a thread grows past 10–15 turns, summarize completed changes, modified file paths, and next steps into a compact `WORKING.md` file so the user can start a fresh chat without losing progress.
