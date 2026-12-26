import { execFileSync } from 'node:child_process'
import { access } from 'node:fs/promises'

const root = new URL('../', import.meta.url)

await access(new URL('dist/index.html', root))
execFileSync('tar', ['-czf', 'site-dist.tar.gz', '-C', 'dist', '.'], {
  cwd: root,
  stdio: 'inherit',
})
