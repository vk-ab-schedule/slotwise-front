#!/usr/bin/env bash
set -euo pipefail

image="ghcr.io/vk-ab-schedule/slotwise-front"
if [[ "$GITHUB_EVENT_NAME" == pull_request ]]; then
  [[ "$PR_NUMBER" =~ ^[0-9]+$ ]]
  prefix="pr-$PR_NUMBER"
else
  [[ "$GITHUB_EVENT_NAME" == push && "$GITHUB_REF_NAME" =~ ^(main|sprint/[A-Za-z0-9._-]{1,108})$ ]]
  prefix=${GITHUB_REF_NAME//\//-}
fi
tag="$image:$prefix-${GITHUB_SHA:0:12}"
docker build --label "org.opencontainers.image.source=$GITHUB_SERVER_URL/$GITHUB_REPOSITORY" \
  --label "org.opencontainers.image.revision=$GITHUB_SHA" -t "$tag" .

name="smoke-front-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
response=$(mktemp)
cleanup() {
  if (( $? != 0 )); then docker logs --tail 100 "$name" || true; fi
  rm -f "$response"
  docker rm -fv "$name" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker run -d --name "$name" -p 127.0.0.1::80 "$tag"
port=$(docker port "$name" 80/tcp | cut -d: -f2)
for attempt in {1..90}; do
  if [[ $(curl -s --max-time 3 -o "$response" -w '%{http_code}' "http://127.0.0.1:$port/") == 200 ]] && cmp -s dist/index.html "$response"; then
    echo "Smoke passed: $tag"
    echo "tag=$tag" >> "$GITHUB_OUTPUT"
    echo "alias=$image:$prefix" >> "$GITHUB_OUTPUT"
    exit 0
  fi
  [[ $(docker inspect -f '{{.State.Running}}' "$name") == true ]] || break
  sleep 2
done
exit 1
