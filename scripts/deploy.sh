#!/usr/bin/env bash
# Moved: the deploy flow lives in deploy/deploy.sh (pinned host key, checksummed archive, non-root build, health
# check before switching, automatic way back). This stub forwards so old habits keep working.
exec bash "$(git rev-parse --show-toplevel)/deploy/deploy.sh" "$@"
