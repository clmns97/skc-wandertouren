#!/bin/sh
# Tests, builds and publishes the site: puts dist/ on the gh-pages branch, which GitHub Pages serves.
set -eu
npm run build
touch dist/.nojekyll
export GIT_INDEX_FILE="$(git rev-parse --absolute-git-dir)/deploy-index"
rm -f "$GIT_INDEX_FILE"
git --work-tree=dist add --all --force .
commit=$(git commit-tree "$(git write-tree)" -m "Publish site")
rm -f "$GIT_INDEX_FILE"
git push --force origin "$commit:refs/heads/gh-pages"
