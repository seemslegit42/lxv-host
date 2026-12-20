# docker-ssh environment recipe

A per-workspace Linux environment that runs as a local Docker container and is
reached over SSH, so Orca treats it like a remote machine.

## Files

| File | Purpose |
| --- | --- |
| `Dockerfile.base` | Debian image with sshd, git/gh, Bun, and the OpenCode agent CLI |
| `docker-ssh-entrypoint.sh` | Generates per-container SSH host keys, writes `authorized_keys`, runs sshd |
| `docker-ssh-base-image.sh` | Builds the base image |
| `docker-ssh-auth.sh` | Interactive one-time sign-in; commits the authenticated image |
| `docker-ssh-create.sh` | Recipe `create`: boots a container and emits the SSH connection JSON |
| `docker-ssh-destroy.sh` | Recipe `destroy`: removes the container and its known_hosts entry |
| `docker-ssh-state.json` | Non-secret per-machine state (image tags, repo URL/ref, project root); generated at runtime and gitignored |
| `setup.sh` | `scripts.setup` hook: runs `bun install` in the checkout |

## One-time setup

1. Build the base image:

   ```bash
   ./scripts/orca-vm/docker-ssh-base-image.sh
   ```

2. Sign the agent and Git in (interactive; run it yourself in a terminal):

   ```bash
   ./scripts/orca-vm/docker-ssh-auth.sh
   ```

3. Check the wiring:

   ```bash
   orca vm recipe doctor docker-ssh --repo-path . --json
   ```

4. Optionally provision a throwaway environment to test `create`/`destroy`:

   ```bash
   orca vm recipe doctor docker-ssh --repo-path . --provision --json
   ```

## How it works

`create` boots a container from the authenticated image, publishes SSH on a
random loopback port (`-p 127.0.0.1::22`), pins that container's host key in
`~/.ssh/known_hosts`, and clones the repository at the requested commit. The
recipe returns an SSH connection block plus `userData` used by `destroy`.
`destroy` removes the container and only the known_hosts entry it recorded.

The generated SSH keypair lives in `ssh/` and is gitignored, as are all
credentials: sign-in state exists only inside the local authenticated image.
