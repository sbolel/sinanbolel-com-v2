import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { test } from 'node:test'

const project = createRequire(import.meta.url)
const requireFrom = (name, parent = project) =>
  createRequire(parent.resolve(name))
const firebaseTools = requireFrom('firebase-tools')

async function temporaryDirectory(t) {
  const directory = await mkdtemp(join(tmpdir(), 'dependency-compat-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  return directory
}

test('Firebase file discovery and Jest coverage match nested files and respect exclusions', async (t) => {
  const directory = await temporaryDirectory(t)
  await mkdir(join(directory, 'nested'))
  for (const name of [
    '.metadata',
    'nested/main.js',
    'nested/main.test.js',
    'firebase-debug.log',
  ]) {
    await writeFile(join(directory, name), '')
  }
  const { listFiles } = project('firebase-tools/lib/listFiles.js')
  assert.deepEqual(listFiles(directory, ['**/*.test.js']).sort(), [
    '.metadata',
    'nested/main.js',
  ])

  const TestExclude = requireFrom('babel-plugin-istanbul')('test-exclude')
  const coverage = new TestExclude({
    cwd: directory,
    extension: ['.js'],
    include: ['**/*.js'],
    exclude: ['**/*.test.js'],
  })
  assert.deepEqual(coverage.globSync(), ['nested/main.js'])
  assert.deepEqual(await coverage.glob(), ['nested/main.js'])
})

test('the JSDOM test environment can parse and serialize HTML with its scoped parser', () => {
  const { JSDOM } = requireFrom('jest-environment-jsdom')('jsdom')
  const dom = new JSDOM('<main><template></template></main>')
  try {
    const template = dom.window.document.querySelector('template')
    template.innerHTML = '<p>Earth 🌍 &amp; sky</p>'
    assert.equal(template.content.textContent, 'Earth 🌍 & sky')
    assert.ok(dom.serialize().includes('<p>Earth 🌍 &amp; sky</p>'))
  } finally {
    dom.window.close()
  }
})

test('Firebase CLI sends a multipart request with matching UUID boundaries', async (t) => {
  const server = createServer(async (request, response) => {
    request.setEncoding('utf8')
    let body = ''
    for await (const chunk of request) body += chunk
    response.setHeader('Content-Type', 'application/json')
    response.end(
      JSON.stringify({ type: request.headers['content-type'], body })
    )
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))

  const { data } = await firebaseTools('gaxios').request({
    url: `http://127.0.0.1:${server.address().port}/upload`,
    method: 'POST',
    noProxy: ['127.0.0.1'],
    multipart: [
      { headers: { 'Content-Type': 'text/plain' }, content: 'sample' },
    ],
  })
  const match = /^multipart\/related; boundary=([\da-f-]+)$/i.exec(data.type)
  assert.ok(match, data.type)
  const boundary = match[1]
  assert.equal(
    data.body,
    `--${boundary}\r\nContent-Type: text/plain\r\n\r\nsample\r\n--${boundary}--`
  )
})

test('Amplify Storage and the AWS SDK preserve XML object keys and scalar types', () => {
  const amplify = requireFrom('aws-amplify')
  const storage = requireFrom('@aws-amplify/storage', amplify)
  const { parser } = storage(
    './providers/s3/utils/client/runtime/xmlParser/pureJs.js'
  )
  const analytics = requireFrom('@aws-amplify/analytics', amplify)
  const firehose = requireFrom('@aws-sdk/client-firehose', analytics)
  const core = requireFrom('@aws-sdk/core', firehose)
  const { parseXML } = core('@aws-sdk/xml-builder')
  const response =
    '<ListBucketResult><Contents><Key>one &amp; two</Key></Contents><IsTruncated>false</IsTruncated></ListBucketResult>'
  const expected = {
    Contents: { Key: 'one & two' },
    IsTruncated: 'false',
  }
  assert.deepEqual(parser.parse(response), expected)
  assert.deepEqual(parseXML(response).ListBucketResult, expected)
})

test('Firebase CLI spawns a child with a spaced argument', async (t) => {
  const directory = await temporaryDirectory(t)
  const script = join(directory, 'args.cjs')
  await writeFile(
    script,
    'process.stdout.write(JSON.stringify(process.argv.slice(2)))'
  )
  let command = process.execPath
  let args = [script, 'two words']
  if (process.platform === 'win32') {
    command = join(directory, 'run.cmd')
    await writeFile(command, `@"${process.execPath}" "%~dp0args.cjs" %*\r\n`)
    args = ['two words']
  }
  const child = firebaseTools('cross-spawn').sync(command, args, {
    encoding: 'utf8',
  })
  assert.ifError(child.error)
  assert.equal(child.status, 0, child.stderr)
  assert.deepEqual(JSON.parse(child.stdout), ['two words'])
})

for (const [consumer, loader] of [
  ['configured npm plugin', project],
  ['semantic-release default npm plugin', requireFrom('semantic-release')],
]) {
  test(`${consumer} packs only the included files`, async (t) => {
    const directory = await temporaryDirectory(t)
    const fixture = join(directory, 'fixture')
    await mkdir(join(fixture, 'lib'), { recursive: true })
    await writeFile(
      join(fixture, 'package.json'),
      JSON.stringify({ name: 'pack-fixture', version: '1.0.0' })
    )
    await writeFile(join(fixture, '.npmignore'), '**/*.test.js\n')
    await writeFile(join(fixture, 'lib', 'index.js'), 'module.exports = 1\n')
    await writeFile(join(fixture, 'lib', 'index.test.js'), '')

    const npmManifest = requireFrom('@semantic-release/npm', loader).resolve(
      'npm/package.json'
    )
    const npm = createRequire(npmManifest)
    const cli = join(dirname(npmManifest), npm('./package.json').bin.npm)
    execFileSync(
      process.execPath,
      [
        cli,
        'pack',
        '--offline',
        '--ignore-scripts',
        '--silent',
        '--pack-destination',
        directory,
        '--cache',
        join(directory, 'cache'),
      ],
      { cwd: fixture, encoding: 'utf8' }
    )
    const entries = []
    await npm('tar').list({
      file: join(directory, 'pack-fixture-1.0.0.tgz'),
      onReadEntry: (entry) => entries.push(entry.path),
    })
    assert.deepEqual(entries.sort(), [
      'package/lib/index.js',
      'package/package.json',
    ])
  })
}
