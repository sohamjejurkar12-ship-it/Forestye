// Runs before `npm run dev` / `npm run build`. If anything here fails, the app does not start.
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const bin = (pkg, file) => join(dirname(require.resolve(`${pkg}/package.json`)), file)
const line = '─'.repeat(58)

function step(label, args) {
  process.stdout.write(`\n${label}\n`)
  const r = spawnSync(process.execPath, args, { stdio: 'inherit' })
  if (r.status !== 0) {
    console.error(`\n${line}\n✖  ${label} failed. Forestye will NOT start.\n   Fix the problem above, then run the command again.\n${line}\n`)
    process.exit(r.status ?? 1)
  }
}

console.log(`${line}\n  Forestye pre-start checks\n${line}`)
step('1/2  Type check', [bin('typescript', 'bin/tsc'), '--noEmit', '-p', 'tsconfig.json'])
step('2/2  Tests (maths, importer, forecast, backtest, screens)', [bin('vitest', 'vitest.mjs'), 'run', '--reporter=dot'])
console.log(`\n${line}\n✔  All checks passed. Starting Forestye…\n${line}\n`)
