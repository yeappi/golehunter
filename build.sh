#!/bin/sh
set -e
rm -rf dist
tsc -p tsconfig.json
cp -r index.html style.css manifest.webmanifest sw.js icons dist/
printf '{"v":"%s"}' "${VERCEL_GIT_COMMIT_SHA:-dev}" > dist/version.json
