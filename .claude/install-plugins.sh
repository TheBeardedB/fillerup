#!/usr/bin/env bash
# Installs every plugin that .claude/settings.json enables.
# A committed enabledPlugins entry does not fetch the plugin, so each teammate runs this once.
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
settings="$project_dir/.claude/settings.json"

command -v jq >/dev/null || { echo "error: jq is required" >&2; exit 1; }
jq -e . "$settings" >/dev/null || { echo "error: cannot read $settings" >&2; exit 1; }

mapfile -t plugins < <(jq -r '.enabledPlugins // {} | to_entries[] | select(.value == true) | .key' "$settings")
((${#plugins[@]})) || { echo "No plugins enabled in $settings"; exit 0; }

# The native installer puts the claude CLI in ~/.local/bin, which is often missing from PATH.
PATH="$PATH:$HOME/.local/bin"

if ! command -v claude >/dev/null; then
  echo "The claude CLI is not on PATH. Run these commands inside Claude Code instead:"
  jq -r '.extraKnownMarketplaces // {} | .[].source | "  /plugin marketplace add \(.repo // .url)"' "$settings"
  printf '  /plugin install %s\n' "${plugins[@]}"
  exit 1
fi

cd "$project_dir"
failed=()

known=$(claude plugin marketplace list --json | jq -r '.[].name') ||
  { echo "error: cannot list plugin marketplaces" >&2; exit 1; }
while IFS=$'\t' read -r name source; do
  grep -qx "$name" <<<"$known" && continue
  echo "Adding marketplace $name"
  claude plugin marketplace add "$source" || failed+=("marketplace $name")
done < <(jq -r '.extraKnownMarketplaces // {} | to_entries[] | [.key, (.value.source | .repo // .url)] | @tsv' "$settings")

for plugin in "${plugins[@]}"; do
  echo "Installing $plugin"
  claude plugin install "$plugin" --scope project || failed+=("$plugin")
done

if ((${#failed[@]})); then
  printf 'Failed: %s\n' "${failed[@]}" >&2
  exit 1
fi
echo "Installed ${#plugins[@]} plugins. Restart Claude Code to load them."
