#!/usr/bin/env bash
# Setup hook for workspaces created from this repository.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

if ! command -v bun >/dev/null 2>&1; then
  echo "setup: bun is required to install dependencies" >&2
  exit 1
fi

bun install
