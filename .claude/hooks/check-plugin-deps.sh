#!/usr/bin/env bash
# SessionStart hook: tells Claude which enabled LSP plugins lack their language-server binary.
set -euo pipefail

project_dir="${CLAUDE_PROJECT_DIR:-$(pwd)}"
settings="$project_dir/.claude/settings.json"
lsp_map="$project_dir/.claude/hooks/lsp-map.tsv"

[[ -f "$settings" && -f "$lsp_map" ]] || exit 0
command -v jq >/dev/null || { echo "Plugin dependency check skipped: jq is not installed."; exit 0; }

enabled=$(jq -r '.enabledPlugins // {} | to_entries[] | select(.value == true) | .key | sub("@.*$"; "")' "$settings")

missing=()
while IFS=$'\t' read -r plugin binary _markers hint; do
  [[ -z "$plugin" || "$plugin" == \#* ]] && continue
  grep -qx "$plugin" <<<"$enabled" || continue
  command -v "$binary" >/dev/null || missing+=("$plugin needs \`$binary\` ($hint)")
done <"$lsp_map"

((${#missing[@]})) || exit 0

message="Missing language servers. Code navigation uses Graphify, then grep, until the user installs them:"
for line in "${missing[@]}"; do message+=$'\n'"- $line"; done

jq -n --arg ctx "$message" '{hookSpecificOutput: {hookEventName: "SessionStart", additionalContext: $ctx}}'
