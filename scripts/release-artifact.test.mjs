import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { test } from 'node:test'

test('the published archive restores the verified site tree and nested assets', async (t) => {
  const manifest = JSON.parse(
    await readFile(new URL('../package.json', import.meta.url), 'utf8')
  )
  const [, github] = manifest.release.plugins.find(
    (plugin) =>
      Array.isArray(plugin) && plugin[0] === '@semantic-release/github'
  )
  assert.deepEqual(
    github.assets.map(({ path }) => path),
    ['site-dist.tar.gz', 'CHANGELOG.md', 'README.md']
  )

  const workspace = await mkdtemp(join(tmpdir(), 'site-release-test-'))
  t.after(() => rm(workspace, { recursive: true, force: true }))

  const site = join(workspace, 'dist')
  const script = join(workspace, 'scripts', 'package-release.mjs')
  const extract = join(workspace, 'extracted')
  await mkdir(join(site, 'assets'), { recursive: true })
  await mkdir(join(site, '.well-known'))
  await mkdir(join(workspace, 'scripts'))
  await mkdir(extract)
  await copyFile(new URL('./package-release.mjs', import.meta.url), script)

  const files = {
    'index.html': '<script src="/assets/index-test.js"></script>',
    'assets/index-test.js': 'export default "release fixture"',
    '.well-known/resource': 'well-known fixture',
  }
  for (const [path, contents] of Object.entries(files)) {
    await writeFile(join(site, path), contents)
  }

  execFileSync(process.execPath, [script], { cwd: workspace })
  execFileSync('tar', ['-xzf', github.assets[0].path, '-C', 'extracted'], {
    cwd: workspace,
  })
  for (const [path, contents] of Object.entries(files)) {
    assert.equal(await readFile(join(extract, path), 'utf8'), contents)
  }
})
