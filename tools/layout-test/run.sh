#!/usr/bin/env bash
# 빌드한 사이트(_site)를 검사하는 테스트 실행기. --no-build면 빌드를 건너뛴다.
set -euo pipefail
export LC_ALL="${LC_ALL:-en_US.UTF-8}" LANG="${LANG:-en_US.UTF-8}"
cd "$(dirname "$0")/../.."

if [[ "${1:-}" != "--no-build" ]]; then
  JEKYLL_ENV=production bundle exec jekyll b -d _site
fi

bundle exec ruby -Itools/layout-test -e 'Dir["tools/layout-test/*_test.rb"].sort.each { |f| require File.expand_path(f) }'
