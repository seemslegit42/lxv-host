#!/usr/bin/env bash
# Create (or reuse) the local Docker SSH environment for one workspace.
# Contract: exactly one JSON object on stdout; progress goes to stderr.
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

require_command docker
docker info >/dev/null 2>&1 || die "docker daemon is not running"

auth_image="$(state_get authImage)"
[[ -n "$auth_image" ]] || die "no authenticated image configured; run scripts/orca-vm/docker-ssh-auth.sh first"
docker image inspect "$auth_image" >/dev/null 2>&1 \
  || die "auth image $auth_image not found; run scripts/orca-vm/docker-ssh-auth.sh"

recipe_id="${ORCA_RECIPE_ID:-docker-ssh}"
instance_id="${ORCA_VM_INSTANCE_ID:-}"
[[ -n "$instance_id" ]] || die "ORCA_VM_INSTANCE_ID is not set; run this script as an Orca environment recipe"
container="$(container_name "$recipe_id" "$instance_id")"

ssh_user="$(state_get sshUsername orca)"
project_root="${ORCA_ENV_PROJECT_ROOT:-$(state_get projectRoot /home/orca/magenta-ki)}"
repo_url="${ORCA_REPO_URL:-$(state_get repoUrl)}"
repo_branch="${ORCA_REPO_BRANCH:-$(state_get repoRef main)}"
repo_head="${ORCA_REPO_REF_HEAD:-}"

key="$(ensure_ssh_key)"
pubkey="$(cat "$key.pub")"

created=0
cleanup_on_error() {
  if [[ "$created" -eq 1 ]]; then
    log "create failed; removing container $container"
    docker rm -f "$container" >/dev/null 2>&1 || true
  fi
}
trap 'status=$?; if [[ $status -ne 0 ]]; then cleanup_on_error; fi; exit $status' EXIT

# Idempotent per instance: a timed-out create may have started the container.
if docker inspect "$container" >/dev/null 2>&1; then
  log "reusing existing container $container"
  if [[ "$(docker inspect -f '{{.State.Running}}' "$container")" != "true" ]]; then
    docker start "$container" >/dev/null
  fi
else
  log "starting container $container"
  docker run -d --name "$container" -p 127.0.0.1::22 \
    -e ORCA_SSH_PUBLIC_KEY="$pubkey" "$auth_image" >/dev/null
  created=1
fi

port="$(container_port "$container")"
[[ -n "$port" ]] || die "container $container is not publishing an SSH port"
wait_for_sshd "$container" 120 || die "sshd did not become ready in $container"

# Pin the host key read over the trusted local docker channel (never disable checking).
host_key="$(docker exec "$container" bash -lc 'cat /etc/ssh/ssh_host_ed25519_key.pub' | awk '{ print $1 " " $2 }')"
[[ -n "$host_key" ]] || die "could not read the SSH host key from $container"
known_hosts_add "$port" "$host_key"

# Git credentials are passed per command; they never land in the image or state file.
token="${GH_TOKEN:-${GITHUB_TOKEN:-}}"
if [[ -z "$token" ]] && command -v gh >/dev/null 2>&1; then
  token="$(gh auth token 2>/dev/null || true)"
fi
[[ -n "$token" ]] || log "warning: no GitHub token found; a private clone may fail"

log "syncing $repo_url ($repo_branch) into $project_root"
docker exec -i -u orca \
  -e HOME=/home/orca \
  -e GH_TOKEN="$token" \
  -e REPO_URL="$repo_url" \
  -e REPO_BRANCH="$repo_branch" \
  -e REPO_REF_HEAD="$repo_head" \
  -e PROJECT_ROOT="$project_root" \
  "$container" bash -s >&2 <<'REMOTE'
set -euo pipefail

if [[ -e "$PROJECT_ROOT" && ! -e "$PROJECT_ROOT/.git" && -n "$(ls -A "$PROJECT_ROOT" 2>/dev/null)" ]]; then
  echo "error: $PROJECT_ROOT exists but is not a git checkout" >&2
  exit 1
fi

askpass=""
if [[ -n "${GH_TOKEN:-}" ]]; then
  askpass="$(mktemp)"
  cat > "$askpass" <<'ASKPASS'
#!/bin/sh
case "$1" in
  Username*) printf '%s\n' 'x-access-token' ;;
  Password*) printf '%s\n' "${GH_TOKEN:?}" ;;
esac
ASKPASS
  chmod 700 "$askpass"
  export GIT_ASKPASS="$askpass" GIT_TERMINAL_PROMPT=0
fi

if [[ ! -e "$PROJECT_ROOT/.git" ]]; then
  mkdir -p "$(dirname "$PROJECT_ROOT")"
  git clone "$REPO_URL" "$PROJECT_ROOT"
fi

cd "$PROJECT_ROOT"
git remote set-url origin "$REPO_URL"
git fetch origin --prune
if [[ -n "${REPO_REF_HEAD:-}" ]]; then
  git checkout -B "$REPO_BRANCH" "$REPO_REF_HEAD"
elif git show-ref --verify --quiet "refs/remotes/origin/$REPO_BRANCH"; then
  git checkout -B "$REPO_BRANCH" "origin/$REPO_BRANCH"
fi

if [[ -n "$askpass" ]]; then rm -f "$askpass"; fi
REMOTE

created=0
trap - EXIT

node -e '
  const [projectRoot, port, username, identityFile, container, hostKey] = process.argv.slice(1);
  const target = {
    label: "Local Docker (SSH)",
    host: "127.0.0.1",
    port: Number(port),
    username,
    identityFile,
    identitiesOnly: true,
  };
  const result = {
    schemaVersion: 1,
    connection: { type: "ssh", projectRoot, target },
    userData: {
      provider: "docker",
      resourceId: container,
      host: "127.0.0.1",
      port: Number(port),
      username,
      identityFile,
      projectRoot,
      hostKey,
    },
  };
  process.stdout.write(JSON.stringify(result) + "\n");
' "$project_root" "$port" "$ssh_user" "$key" "$container" "$host_key"
