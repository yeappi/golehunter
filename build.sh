#!/bin/sh
set -e
rm -rf dist
tsc -p tsconfig.json
cp index.html style.css dist/
printf '{"v":"%s"}' "${VERCEL_GIT_COMMIT_SHA:-dev}" > dist/version.json
