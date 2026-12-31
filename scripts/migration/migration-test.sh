#!/usr/bin/env bash
# Wivre maintains one frozen comparison baseline and tests disposable data in Actions.
set -euo pipefail
usage() {
    cat <<'HELP'
Wivre storage verification
  migration-test.sh [--candidate RUN_ID] [--plan]
  test-migration-all-dbs.sh [--candidate RUN_ID] [--plan]
  migration-test-all.sh --candidate RUN_ID [--plan]

The baseline is Wivre Beta23. A candidate is a successful Wivre hosted candidate run.
--plan prints the exact owner-only GitHub Actions commands without submitting them.
HELP
}
mode=${WIVRE_CHECK_GROUP:-upgrade}
candidate=${CANDIDATE_RUN:-}
plan=false
while (( $# )); do
    case $1 in
        --candidate) [[ $# -ge 2 ]] || { usage >&2; exit 2; }; candidate=$2; shift 2 ;;
        --plan) plan=true; shift ;;
        -h|--help) usage; exit 0 ;;
        *) usage >&2; exit 2 ;;
    esac
done
if [[ -n ${TAG:-} || ( -n $candidate && ! $candidate =~ ^[1-9][0-9]{0,18}$ ) ]]; then
    echo 'Use CANDIDATE_RUN with a numeric Wivre Actions run. Version tags are unsupported.' >&2
    exit 2
fi
phases=(migration)
case "$mode" in
    upgrade) ;;
    engines) phases+=(storage-engines) ;;
    all)
        [[ -n $candidate ]] || { usage >&2; exit 2; }
        phases+=(storage-engines storage-copy history-10g)
        ;;
    *) usage >&2; exit 2 ;;
esac
repo=tinelese/wivre
if [[ $plan == false ]]; then
    [[ $(gh api user --jq .id) == 345235920 ]] || { echo 'Only the Wivre owner can dispatch these runs.' >&2; exit 1; }
    if [[ -n $candidate ]]; then
        gh api "repos/$repo/actions/runs/$candidate" --jq '
          .head_repository.id == 1512096884 and .actor.id == 345235920 and .triggering_actor.id == 345235920 and
          .head_branch == "main" and .event == "workflow_dispatch" and .path == ".github/workflows/hosted.yml" and
          .conclusion == "success" and .display_title == "Hosted candidate at main"' | grep -qx true ||
            { echo 'Expected a successful Wivre candidate on main.' >&2; exit 1; }
    fi
fi
for phase in "${phases[@]}"; do
    args=(gh workflow run hosted.yml --repo "$repo" --ref main -f "phase=$phase")
    if [[ -n $candidate && ( $phase == migration || $phase == history-10g ) ]]; then
        args+=(-f "candidate_run=$candidate")
    fi
    if [[ $plan == true ]]; then
        printf '%s\n' "${args[*]}"
    else
        "${args[@]}"
    fi
done
