#!/usr/bin/env bash
# The README's "Try it" commands, typed as written, on a computer with Docker and nothing else
# running Footnote (the CI job "The README's Quick start on Linux, as written"). Run it from a checkout,
# after npm ci and npx playwright install chromium:
#
#   bash tests/image/quick-start.sh
#
# It reads the commands from the README's first sh block under "## Try it" (indented, inside a
# numbered list) and checks, in this order:
#   1. The clone address answers, and the clone makes the folder the README changes into. The
#      clone is of this checkout, so it runs the code under test.
#   2. The README's start, `docker compose -f compose.yaml -f compose.images.yaml up`, in the
#      foreground, loads the demo; its ready service (compose.yaml) then asks the README's question
#      and says "Footnote is ready: open http://localhost:8080". It would pull the release's
#      published images, which can be behind this checkout, so the images are first built from the
#      clone under the names compose.images.yaml gives them, and the start finds them there and
#      pulls nothing. The command still runs as written, on the code under test. The release pulls
#      the published images themselves and runs the demo on them (.github/workflows/demo-images.yml).
#      The time of the build, which `docker compose up` alone does on a stranger's computer (the
#      README says it can take ten minutes), and of the start are printed.
#   3. In a browser: it opens as Ravi Kapoor (the README says "You are Ravi Kapoor"), Ask answers
#      Checked with the customs rule first, View as switches to Jon Abara and Maria Lindqvist,
#      and Sign out shows every demo person (tests/e2e-seed/demo.spec.ts). Then the first page,
#      the Context list and a scripted answer are timed (scripts/time-demo.ts).
#   4. `footnote check` from this computer, as a person runs it: Checked with the customs rule
#      first through http://localhost:8080, and the MCP address the README connects Claude Code to
#      asks for sign-in.
#   5. Ctrl+C stops it (the README says so), and `docker compose down --volumes` removes the data.
#   6. FOOTNOTE_WEB_PORT=8081 FOOTNOTE_PORT=3001 in front of docker compose moves both ports, and
#      the ready service and the check follow them.
#
# View as, Sign out, `docker compose down --volumes`, the moved ports and the MCP address are not
# in the "Try it" steps: docs/try-the-demo.md and the old Quick start promised them, and this
# script keeps checking them.
#
# It uses the ports 8080, 3000, 8081 and 3001, and the compose project footnote: stop anything else
# there first. Everything it makes is removed at the end, the images included, so a release's
# published images pulled on this computer before are removed with them.
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d)
summary=${GITHUB_STEP_SUMMARY:-/dev/null}
fail() {
  echo "not ok - $1" >&2
  exit 1
}

# The README's first sh block under "## Try it", without the indent of the list it sits in.
block=$(awk '
  /^## / { inside = ($0 == "## Try it") }
  inside && /^ *```sh$/ { reading = 1; next }
  reading && /^ *```$/ { exit }
  reading { sub(/^ +/, ""); print }
' "$root/README.md")
[ "$(wc -l <<< "$block")" -eq 2 ] || fail "the Try it block is two commands"$'\n'"$block"
clone=$(sed -n 1p <<< "$block")
up=$(sed -n 2p <<< "$block")
[[ $clone =~ ^git\ clone\ ([^ ]+)\ \&\&\ cd\ ([^ ]+)$ ]] ||
  fail "the first command clones and changes into the clone: $clone"
url=${BASH_REMATCH[1]}
folder=${BASH_REMATCH[2]}
[ "$up" = 'docker compose -f compose.yaml -f compose.images.yaml up' ] ||
  fail "the second command starts the published images: $up"

project=$work/$folder
up_pid=
stop() { # Ctrl+C, as a person presses it in the terminal running the start
  [ -n "$up_pid" ] || return 0
  kill -INT -- "-$up_pid" 2> /dev/null || true
  for _ in $(seq 120); do
    kill -0 "$up_pid" 2> /dev/null || break
    sleep 1
  done
  if kill -0 "$up_pid" 2> /dev/null; then return 1; fi
  wait "$up_pid" || true
  up_pid=
}
# The images the start runs, built from the clone under the release's names.
images() {
  (cd "$project" && docker compose -f compose.yaml -f compose.images.yaml config --images) |
    grep '^ghcr\.io/' | sort -u
}
cleanup() {
  stop || true
  if [ -d "$project" ]; then
    (cd "$project" && docker compose down --volumes > /dev/null 2>&1) || true
    # shellcheck disable=SC2046 # one image name per line
    docker image rm $(images 2> /dev/null) > /dev/null 2>&1 || true
  fi
  rm -rf "$work"
}
trap cleanup EXIT

# Started as a job of its own, in a process group of its own, so a SIGINT to the group reaches it
# as Ctrl+C would: a shell without job control starts background commands deaf to SIGINT.
start() { # log file, then the environment to start with
  local log=$1
  shift
  set -m
  # shellcheck disable=SC2086 # the README's command, split into its words
  (cd "$project" && exec env "$@" $up < /dev/null > "$log" 2>&1) &
  up_pid=$!
  set +m
}
ready() { # web port, log file: seconds until compose's ready service says it is ready there
  local port=$1 log=$2 started=$SECONDS state said
  for _ in $(seq 1500); do
    kill -0 "$up_pid" 2> /dev/null || fail "the start kept running"$'\n'"$(tail -n 100 "$log")"
    state=$(cd "$project" && docker compose ps --all --format '{{.State}} {{.ExitCode}}' ready 2> /dev/null)
    if [[ $state == exited* ]]; then
      said=$(cd "$project" && docker compose logs --no-color --no-log-prefix ready)
      [ "$state" = 'exited 0' ] &&
        [ "$(tail -n 1 <<< "$said")" = "Footnote is ready: open http://localhost:$port" ] ||
        fail "the ready service says Footnote is ready on port $port ($state)"$'\n'"$said"
      echo $((SECONDS - started))
      return 0
    fi
    sleep 1
  done
  fail "the ready service says Footnote is ready within 25 minutes"$'\n'"$(tail -n 100 "$log")"
}

# 1. The clone.
git ls-remote --exit-code "$url" HEAD > /dev/null || fail "the clone address answers: $url"
(cd "$work" && eval "${clone/"$url"/"file://$root"}" && [ "$(pwd)" = "$project" ]) ||
  fail "the clone makes the folder $folder and changes into it"
[ -f "$project/compose.yaml" ] || fail "the clone has compose.yaml"
echo "ok - $url answers, and the clone makes $folder"

# 2. The images, built from the clone under the release's names, then the first start.
built=$SECONDS
(cd "$project" && docker compose -f compose.yaml -f compose.images.yaml build) ||
  fail "the images build from the clone"
built=$((SECONDS - built))
# shellcheck disable=SC2046 # one image name per line
ids=$(docker image inspect --format '{{.Id}}' $(images))
echo "ok - the images built from the clone in $built seconds, as $(images | paste -sd ' ' -)"
start "$work/up.log"
first=$(ready 8080 "$work/up.log")
curl --fail --silent --show-error http://localhost:8080/ > /dev/null || fail 'http://localhost:8080 opens'
# shellcheck disable=SC2046 # one image name per line
[ "$(docker image inspect --format '{{.Id}}' $(images))" = "$ids" ] ||
  fail 'the start runs the images built from the clone, and pulls none of them'
echo "ok - the README's start loaded the demo and said it is ready in $first seconds"
printf '### The Quick start on this runner\n\n- Building the images from the clone, as docker compose up does: %s s\n- First start on them, loading the demo and the ready check: %s s\n' \
  "$built" "$first" >> "$summary"

# 3. In a browser, then timed.
(cd "$root" && PW_SEED_BASE_URL=http://localhost:8080 npx playwright test -c playwright.seed.config.ts \
  tests/e2e-seed/demo.spec.ts) || fail 'the demo opens as Ravi Kapoor, View as and Sign out work'
echo 'ok - it opens as Ravi Kapoor, View as switches, and Sign out shows everyone'
(cd "$root" && node scripts/time-demo.ts http://localhost:8080 5) || fail 'the demo is timed in a browser'

# 4. The check from this computer: the question through the web app, and the address
# `claude mcp add` is given asks an agent to sign in and names where.
(cd "$root" && node src/cli/main.ts check http://localhost:8080 --mcp http://localhost:3000/mcp) ||
  fail 'footnote check says it is ready from this computer'
echo 'ok - footnote check: Checked with the customs rule first, and http://localhost:3000/mcp asks an agent to sign in'

# 5. Ctrl+C, then docker compose down --volumes.
stop || fail "Ctrl+C stops the start"$'\n'"$(tail -n 50 "$work/up.log")"
running=$(cd "$project" && docker compose ps --quiet --status running)
[ -z "$running" ] || fail 'Ctrl+C stops every container'
(cd "$project" && docker compose down --volumes)
volumes=$(docker volume ls --quiet --filter label=com.docker.compose.project=footnote)
[ -z "$volumes" ] || fail "docker compose down --volumes removes the data: $volumes"
echo 'ok - Ctrl+C stops it, and docker compose down --volumes removes the data'

# 6. Both ports moved, on the images the first start built.
start "$work/moved.log" FOOTNOTE_WEB_PORT=8081 FOOTNOTE_PORT=3001
again=$(ready 8081 "$work/moved.log")
if curl --silent --max-time 2 http://127.0.0.1:8080/ > /dev/null; then fail 'nothing answers on 8080 then'; fi
(cd "$root" && node src/cli/main.ts check http://localhost:8081 --mcp http://localhost:3001/mcp) ||
  fail 'footnote check says it is ready on 8081, and agents connect to port 3001'
echo "ok - the ports move to 8081 and 3001, and a start on built images was ready in $again seconds"
printf -- '- A start on built images, loading the demo into a new database and the ready check: %s s\n\n' "$again" >> "$summary"
stop || fail 'Ctrl+C stops it again'
(cd "$project" && docker compose down --volumes)

echo 'The Quick start works as the README says.'
