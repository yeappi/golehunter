#!/bin/sh
set -e
rm -rf dist
tsc -p tsconfig.json
cp index.html style.css dist/
