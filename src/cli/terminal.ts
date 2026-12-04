/**
 * What `footnote` does at the person's terminal and desktop: a question whose answer is not shown
 * as it is typed (a model key), and opening an address in their browser. main.ts gives both to the
 * commands only when a person is at a terminal.
 */
import { spawn } from 'node:child_process'

/** A terminal's input as the hidden question reads it: raw mode, and its keys as text. */
export type KeyInput = {
  on(event: 'data', listener: (chunk: string | Buffer) => void): unknown
  off(event: 'data', listener: (chunk: string | Buffer) => void): unknown
  resume(): unknown
  pause(): unknown
  setRawMode(mode: boolean): unknown
  setEncoding(encoding: BufferEncoding): unknown
}

/**
 * Asks `question` and reads the answer with nothing echoed: no character, no mask, so neither the
 * screen nor a recording of it holds the answer. Enter ends it; Backspace takes back a character;
 * Ctrl+C or Ctrl+D with nothing typed gives no answer (''). A paste arrives whole, its terminal's
 * bracketing removed. The answer is never written anywhere.
 */
export function readHidden(
  question: string,
  input: KeyInput,
  output: { write(text: string): unknown },
): Promise<string> {
  output.write(question)
  input.setRawMode(true)
  input.setEncoding('utf8')
  input.resume()
  let typed = ''
  // Inside an escape sequence (a paste's bracket, an arrow key): skipped to its final character.
  let escape = false
  return new Promise((done) => {
    const finish = (answer: string) => {
      input.off('data', read)
      input.setRawMode(false)
      input.pause()
      output.write('\n')
      done(answer)
    }
    const read = (chunk: string | Buffer) => {
      for (const character of String(chunk)) {
        if (escape) {
          if (/[A-Za-z~]/.test(character)) escape = false
          continue
        }
        if (character === '\u001b') escape = true
        else if (character === '\r' || character === '\n') return finish(typed)
        else if (character === '\u0003') return finish('')
        else if (character === '\u0004') return finish(typed)
        else if (character === '\u007f' || character === '\b') typed = typed.slice(0, -1)
        else if (character >= ' ') typed += character
      }
    }
    input.on('data', read)
  })
}

/** The command that opens an address in the person's browser, on each system. */
export function browserCommand(url: string, platform: string = process.platform) {
  if (platform === 'darwin') return { command: 'open', args: [url] }
  if (platform === 'win32')
    return { command: 'rundll32', args: ['url.dll,FileProtocolHandler', url] }
  return { command: 'xdg-open', args: [url] }
}

/**
 * Opens the address in the person's browser: true once the system's opener took it, false when
 * there is none (a computer without a desktop) or it refused. Waits at most a few seconds: an
 * opener that is still running then has taken it.
 */
export function openBrowser(url: string): Promise<boolean> {
  const { command, args } = browserCommand(url)
  return new Promise((done) => {
    const child = spawn(command, args, { stdio: 'ignore', detached: true, windowsHide: true })
    const timer = setTimeout(() => {
      child.unref()
      done(true)
    }, 5_000)
    child.once('error', () => {
      clearTimeout(timer)
      done(false)
    })
    child.once('exit', (code) => {
      clearTimeout(timer)
      done(code === 0)
    })
  })
}
