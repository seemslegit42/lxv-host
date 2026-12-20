#!/usr/bin/env bash
# Build the base image used by the docker-ssh environment recipe.
# Local and free; run it whenever Dockerfile.base changes.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

require_docker
BASE_IMAGE="$(state_get baseImage 'orca-docker-ssh-base:local')"

log "building base image: $BASE_IMAGE"
docker build --file "$SCRIPT_DIR/Dockerfile.base" --tag "$BASE_IMAGE" "$SCRIPT_DIR" >&2

state_set "baseImage=$BASE_IMAGE"
cat "$STATE_FILE"
