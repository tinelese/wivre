#!/usr/bin/env bash
# Only on GitHub's managed image. The private mount lasts for this test.
set -euo pipefail
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_ENVIRONMENT" == github-hosted && $EUID != 0 ]]
[[ "$GITHUB_REPOSITORY" == tinelese/wivre-recovery && "$GITHUB_REF" == refs/heads/main ]]
[[ "$GITHUB_ACTOR" == tinelese && "$GITHUB_EVENT_NAME" == workflow_dispatch ]]
[[ $# == 3 ]]
umask 077
anchor=$(mktemp "$RUNNER_TEMP/wivre-test-anchor.XXXXXXXX")
trap 'unlink "$anchor"' EXIT

# A managed runner may prohibit user-ID mapping via bubblewrap. Limit the
# privileged setup to a single bind mount, then drop privileges before
# invoking the test, X11, the gateway or any binary from the checkout.
sudo -n -- /usr/bin/unshare --mount --propagation private -- /bin/sh -eu -c '
    anchor=$1
    uid=$2
    gid=$3
    shift 3
    test "$uid" -gt 0
    /usr/bin/mount -o bind,ro -- "$anchor" /etc/ssl/certs/ca-certificates.crt
    exec /usr/bin/setpriv --reuid "$uid" --regid "$gid" --init-groups --no-new-privs -- \
        /usr/bin/env -i WIVRE_TEST_DISPLAY=isolated WIVRE_TEST_ANCHOR="$anchor" "$@"
' wivre-namespace "$anchor" "$(id -u)" "$(id -g)" "HOME=$HOME" "PATH=$PATH" "LANG=${LANG:-C.UTF-8}" \
    "TMPDIR=$TMPDIR" dbus-run-session -- xvfb-run -a -s '-screen 0 1500x1000x24' \
    python3 -B scripts/wivre/desktop-smoke.py "$1" "$2" --remote "$3"
