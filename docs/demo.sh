#!/usr/bin/env bash
set -eu
cli="$(cd "$(dirname "$0")/.." && pwd)/dist/cli.js"
pickit(){ node "$cli" "$@"; }
cd "$(mktemp -d)"
echo "Demo repository in $PWD"
git init -q -b main
git config user.name Demo
git config user.email demo@example.org
mkdir -p src
cat > src/search.ts <<'JS'
export function search(items: string[], query: string) {
  return items.filter(item => item.includes(query))
}
JS
echo '# Atlas' > README.md
git add .
git commit -qm base
pickit init
pickit start 'Make search case insensitive'
sed -i '2c\  const term = query.trim().toLowerCase()\n  return items.filter(item =>\n    item.toLowerCase().includes(term)\n  )' src/search.ts
pickit checkpoint
echo 'Human notes' >> README.md
pickit start 'Add a keyboard shortcut'
echo "export const shortcut = 'Ctrl+K'" > src/keys.ts
pickit checkpoint
pickit start 'Cover empty queries'
echo "import { search } from './search.ts'
import assert from 'node:assert/strict'

assert.deepEqual(search([], ''), [])" > src/search.test.ts
pickit checkpoint
pickit history
pickit compare 1 before:2 | grep -q "Human notes"
pickit copy 1 src/search.ts --output .git/recovered.ts
cmp .git/recovered.ts src/search.ts
pickit trace --test "test -e src/search.ts" | grep -q "All tested snapshots passed"
test "$(pickit find 'Ctrl+K' --ids)" = '2.1.1'
pickit save search 1,3
pickit split feature/search=@search feature/shortcut=2 --onto main --apply
test "$(git diff --name-only main feature/shortcut)" = src/keys.ts
test "$(git rev-list --count main..feature/search)" = 2
pickit extract 1,3 --branch verify --apply
test "$(git diff --name-only main verify)" = "$(printf 'src/search.test.ts\nsrc/search.ts')"
test "$(git rev-list --count main..verify)" = 2
grep -q 'Human notes' README.md
pickit undo 2 --apply
pickit restore 1 --apply
test -f src/keys.ts
if [ "${1:-}" != "--check" ]; then pickit; fi
