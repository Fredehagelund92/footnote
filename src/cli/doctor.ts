/**
 * `footnote doctor`: whether this computer and checkout can run Footnote's own PostgreSQL, one ok
 * or fail line per check, each failure with what to do. It reads only: it downloads, makes, starts
 * and keeps nothing, and it prints no secret (it reads none).
 */
import { access, constants, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  addressOf,
  ask,
  buildFor,
  type Cluster,
  findPrograms,
  freeBytes,
  inspect,
  keptPort,
  orphanedText,
  startingText,
  nearestFolder,
  notTestedOnWindows,
  portFree,
  programsDir,
  verifyPrograms,
} from './postgres.ts'

export type DoctorLine = {
  check: 'node' | 'platform' | 'postgres' | 'port' | 'folder' | 'database' | 'disk'
  ok: boolean
  /** Passes, but says something to read: Windows, which is not tested yet. */
  warning?: boolean
  said: string
}

export type DoctorInput = {
  checkout: string
  cluster: Cluster
  cache: string
  node: string
  platform: string
  arch: string
  /** The user's id, where there is one: PostgreSQL does not run as root (0). */
  uid: number | null
  /** Re-hash every installed file against the list the download recorded (slower). */
  verify?: boolean
}

/** What a first start needs on disk: the programs once (about 0.5 GB), and room for the demo. */
const ROOM = 1e9

const gb = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`

async function nodeLine(input: DoctorInput): Promise<DoctorLine> {
  let wanted: number | null = null
  try {
    wanted = Number.parseInt(await readFile(join(input.checkout, '.nvmrc'), 'utf8'), 10)
  } catch {
    // A checkout without .nvmrc asks for no version.
  }
  const major = Number.parseInt(input.node, 10)
  if (wanted && major < wanted)
    return {
      check: 'node',
      ok: false,
      said: `${input.node}, but .nvmrc asks for ${wanted}: install Node ${wanted}`,
    }
  return {
    check: 'node',
    ok: true,
    said: `${input.node}${wanted ? ` (.nvmrc asks for ${wanted})` : ''}`,
  }
}

async function folderLine(cluster: Cluster): Promise<DoctorLine> {
  const at = await nearestFolder(cluster.data)
  try {
    await access(at, constants.W_OK)
    return { check: 'folder', ok: true, said: `${cluster.data} can be written` }
  } catch {
    return {
      check: 'folder',
      ok: false,
      said: `${at} cannot be written, so ${cluster.data} cannot be kept there`,
    }
  }
}

export async function doctor(input: DoctorInput): Promise<DoctorLine[]> {
  const { cluster } = input
  const lines: DoctorLine[] = [await nodeLine(input)]
  const untested = notTestedOnWindows(input.platform)
  if (untested)
    lines.push({ check: 'platform', ok: true, warning: true, said: `not tested yet. ${untested}` })

  const build = buildFor(input.platform, input.arch)
  let installed = false
  if ('unsupported' in build) lines.push({ check: 'postgres', ok: false, said: build.unsupported })
  else if (input.uid === 0)
    lines.push({
      check: 'postgres',
      ok: false,
      said: 'PostgreSQL does not run as root: run footnote as an ordinary user',
    })
  else {
    const programs = await findPrograms(input.cache, build)
    installed = 'dir' in programs
    const bad = 'dir' in programs && input.verify ? await verifyPrograms(input.cache, build) : []
    lines.push(
      !('dir' in programs)
        ? {
            check: 'postgres',
            ok: false,
            said: `${build.server}: ${programs.missing}. footnote db start downloads it once`,
          }
        : bad.length
          ? {
              check: 'postgres',
              ok: false,
              said: `${programs.dir} does not match its download: ${bad.join('; ')}. Delete it, and footnote db start downloads it again`,
            }
          : {
              check: 'postgres',
              ok: true,
              said: input.verify
                ? `${programs.server}, the pinned build, digest verified (${programs.dir})`
                : `${programs.server}, install marker matches the pinned build (${programs.dir}); footnote doctor --verify re-hashes every file`,
            },
    )
  }

  const state = await inspect(cluster)
  const { port, kept } = await keptPort(cluster)
  if (state.state === 'running' || state.state === 'orphaned' || state.state === 'starting')
    lines.push({
      check: 'port',
      ok: true,
      said: `${port} on 127.0.0.1 is this checkout's PostgreSQL`,
    })
  else if (await portFree(port))
    lines.push({
      check: 'port',
      ok: true,
      said: `${port} on 127.0.0.1 is free${kept ? '' : ' (the first this checkout tries)'}`,
    })
  else
    lines.push({
      check: 'port',
      ok: false,
      said: kept
        ? `${port} on 127.0.0.1, this checkout's, is in use by another program: free it, or keep another with footnote db start --port <port>`
        : `${port} on 127.0.0.1 is in use by another program: footnote db start tries the next one`,
    })

  lines.push(await folderLine(cluster))

  if (state.state === 'running')
    try {
      const server = await ask(cluster, state.owner.port)
      lines.push({
        check: 'database',
        ok: true,
        said: `${addressOf(state.owner.port)} answers: PostgreSQL ${server}`,
      })
    } catch (error) {
      lines.push({
        check: 'database',
        ok: false,
        said: `${addressOf(state.owner.port)} does not answer: ${(error as Error).message}`,
      })
    }
  else if (state.state === 'orphaned')
    lines.push({ check: 'database', ok: false, said: orphanedText(state.pid) })
  else if (state.state === 'starting')
    lines.push({ check: 'database', ok: true, said: startingText(state.pid) })
  else if (state.state === 'foreign')
    lines.push({
      check: 'database',
      ok: false,
      said: `a PostgreSQL footnote did not start (process ${state.pid}) is using ${cluster.data}: stop it the way it was started`,
    })
  else
    lines.push({
      check: 'database',
      ok: true,
      said: state.stale
        ? `not running: it stopped without footnote (process ${state.stale.pid}), and the next start clears what it left`
        : 'not running: footnote db start starts it',
    })

  const cache = 'unsupported' in build ? input.cache : programsDir(input.cache, build)
  const forData = await freeBytes(cluster.data)
  const forCache = await freeBytes(cache)
  const short = [
    forData < ROOM ? `${gb(forData)} free for ${cluster.data}` : null,
    !installed && forCache < ROOM ? `${gb(forCache)} free for ${cache}` : null,
  ].filter(Boolean)
  lines.push(
    short.length
      ? {
          check: 'disk',
          ok: false,
          said: `${short.join(', and ')}: PostgreSQL needs about ${gb(ROOM)}`,
        }
      : {
          check: 'disk',
          ok: true,
          said:
            forData === forCache
              ? `${gb(forData)} free`
              : `${gb(forData)} free for the data folder, ${gb(forCache)} for the cache`,
        },
  )
  return lines
}

/** The lines as printed: ok or fail, the check's name, what it found. */
export function describeDoctor(lines: readonly DoctorLine[]): string[] {
  const names = {
    node: 'Node',
    platform: 'Windows',
    postgres: 'PostgreSQL',
    port: 'Port',
    folder: 'Data folder',
    database: 'Database',
    disk: 'Disk',
  }
  const failed = lines.filter((line) => !line.ok).length
  return [
    ...lines.map(
      (line) =>
        `${(!line.ok ? 'fail' : line.warning ? 'warn' : 'ok').padEnd(6)}${names[line.check].padEnd(13)}${line.said}`,
    ),
    failed ? `${failed} of ${lines.length} checks failed.` : 'Every check passed.',
  ]
}
