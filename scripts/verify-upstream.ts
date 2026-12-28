import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const root = 'vendor/opentape'
const manifest = JSON.parse(readFileSync('docs/opentape-files.json', 'utf8')) as Record<string, string>
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && e.name !== 'REVISION')
  .map((e) => relative(root, join(e.parentPath, e.name)).replaceAll('\\', '/'))
  .sort()
assert.deepEqual(files, Object.keys(manifest).sort())
assert.equal(
  readFileSync(join(root, 'REVISION'), 'utf8').trim(),
  'fa9155f20717bc8382214d716fb40b324f8e7105',
)
for (const file of files) {
  const digest = createHash('sha256')
    .update(readFileSync(join(root, file)))
    .digest('hex')
  assert.equal(digest, manifest[file], file)
}
console.log('OpenTape · ' + files.length + ' verified files')
