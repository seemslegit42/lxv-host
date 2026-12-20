#!/usr/bin/env bash
# Interactive authentication step for the docker-ssh environment.
#
# Starts a throwaway container from the base image, asks you to sign in there
# (OpenCode and GitHub), then commits the result as the authenticated image that
# each workspace boots from. Credentials stay inside that local image; they are
# never written to this repository or its state file.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

require_docker

BASE_IMAGE="$(state_get baseImage 'orca-docker-ssh-base:local')"
AUTH_IMAGE="$(state_get authImage 'orca-docker-ssh-auth:local')"
docker image inspect "$BASE_IMAGE" >/dev/null 2>&1 \
  || die "base image $BASE_IMAGE not found; run scripts/orca-vm/docker-ssh-base-image.sh first"

PUBKEY="$(cat "$(ensure_ssh_key).pub")"
CONTAINER="orca-docker-ssh-auth-$$"

cleanup() { docker rm -f "$CONTAINER" >/dev/null 2>&1 || true; }
trap cleanup EXIT

log "starting authentication container: $CONTAINER"
docker run -d --name "$CONTAINER" -p 127.0.0.1::22 -e ORCA_SSH_PUBLIC_KEY="$PUBKEY" "$BASE_IMAGE" >/dev/null
wait_for_sshd "$CONTAINER" || die "sshd did not start inside $CONTAINER"

cat >&2 <<EOF

Authenticate the agent and Git inside the container.
Run these in another terminal - the logins are interactive, so they are yours to do:

  docker exec -it -u orca -e HOME=/home/orca $CONTAINER bash -lc 'opencode auth login'
  docker exec -it -u orca -e HOME=/home/orca $CONTAINER bash -lc 'gh auth login --hostname github.com --git-protocol https --web'
  docker exec -it -u orca -e HOME=/home/orca $CONTAINER bash -lc 'gh auth setup-git'

EOF

while true; do
  printf 'Press Enter when the logins are done (or type abort): ' >&2
  read -r answer
  [ "$answer" = "abort" ] && die "aborted by user"

  ok=1
  auth_output="$(docker exec -u orca -e HOME=/home/orca "$CONTAINER" bash -lc 'opencode auth list' 2>&1 || true)"
  printf '%s\n' "$auth_output" >&2
  printf '%s\n' "$auth_output" | grep -qi 'stored' || ok=0

  if ! docker exec -u orca -e HOME=/home/orca "$CONTAINER" bash -lc 'gh auth status' >&2; then
    ok=0
  fi

  [ "$ok" = 1 ] && break
  log "authentication is incomplete; finish the logins and press Enter again"
done

# The authenticated image must not carry host keys or a runtime authorized_keys.
docker exec "$CONTAINER" bash -c 'rm -f /etc/ssh/ssh_host_* /home/orca/.ssh/authorized_keys /home/orca/.bash_history'
docker stop "$CONTAINER" >/dev/null

log "committing authenticated image: $AUTH_IMAGE"
docker commit \
  --change='ENTRYPOINT ["/usr/local/bin/orca-docker-ssh-entrypoint"]' \
  "$CONTAINER" "$AUTH_IMAGE" >&2

state_set "authImage=$AUTH_IMAGE"
cat "$STATE_FILE"
