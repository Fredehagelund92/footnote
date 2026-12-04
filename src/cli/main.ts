/** Entry point of `footnote` (`npm run footnote -- <command>`); src/cli/commands.ts has the commands. */
import { createInterface } from 'node:readline/promises'
import { run } from './commands.ts'
import { openBrowser, readHidden } from './terminal.ts'

/** A question at the terminal; with no terminal there is no one to answer, so none is asked. */
async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stderr })
  try {
    return await new Promise<string>((done) => {
      rl.once('close', () => done(''))
      rl.question(question).then(done, () => done(''))
    })
  } finally {
    rl.close()
  }
}

/** A question whose answer is not shown as it is typed: a model key. */
const secret = (question: string) => readHidden(question, process.stdin, process.stderr)

// A person at the terminal is asked, and sees the browser open; a script or an agent is not.
const terminal = process.stdin.isTTY && process.stdout.isTTY

process.exitCode = await run(process.argv.slice(2), {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  env: process.env,
  ...(process.stdin.isTTY ? { ask, secret } : {}),
  ...(terminal ? { open: openBrowser } : {}),
})
