#!/usr/bin/env bash
# PostToolUse hook: run Prettier on the file Claude just wrote or edited.
# Files Prettier doesn't handle or that .prettierignore lists are skipped.
f=$(jq -r '.tool_response.filePath // .tool_input.file_path // empty')
[ -n "$f" ] && [ -f "$f" ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 0
exec ./node_modules/.bin/prettier --write --ignore-unknown --log-level warn "$f"
