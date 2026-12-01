/** Entry point of `footnote` (`npm run footnote -- <command>`); src/cli/commands.ts has the commands. */
import { createInterface } from 'node:readline/promises'
import { run } from './commands.ts'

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

process.exitCode = await run(process.argv.slice(2), {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  env: process.env,
  ...(process.stdin.isTTY ? { ask } : {}),
})
