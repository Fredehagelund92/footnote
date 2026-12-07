import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readdir, readFile, readlink, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse } from 'yaml'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { run } from '../../src/cli/commands.ts'
import { describeDoctor, doctor } from '../../src/cli/doctor.ts'
import {
  buildFor,
  cacheDir,
  clusterIn,
  ensurePrograms,
  firstPort,
  inspect,
  isOwned,
  notTestedOnWindows,
  type Owner,
  pinned,
  portFree,
  processInfo,
  programsDir,
  start,
  stop,
} from '../../src/cli/postgres.ts'

/*
  `footnote db` and `footnote doctor` without a real PostgreSQL: the pinned builds, where they are
  kept, the download refused on a wrong digest, the ownership rules that keep a stop off any
  process footnote did not start, and the doctor's lines. tests/embedded-postgres runs the real
  server (npm run test:embedded-postgres).
*/

let scratch: string
beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'footnote-db-'))
})
afterAll(async () => {
  await rm(scratch, { recursive: true, force: true })
})

/** A stand-in package, shaped as the registry's: programs, a library and its symlink list. */
async function standInPackage(
  server = '18.6',
  suffix = '',
): Promise<{ bytes: Buffer; integrity: string }> {
  const root = await mkdtemp(join(scratch, 'package-'))
  const native = join(root, 'package', 'native')
  await mkdir(join(native, 'bin'), { recursive: true })
  await mkdir(join(native, 'lib'), { recursive: true })
  for (const program of ['initdb', 'pg_ctl'])
    await writeFile(join(native, 'bin', program + suffix), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  await writeFile(
    join(native, 'bin', `postgres${suffix}`),
    `#!/bin/sh\necho "postgres (PostgreSQL) ${server}"\n`,
    { mode: 0o755 },
  )
  await writeFile(join(native, 'lib', 'libpq.so.5.18'), 'library')
  await writeFile(
    join(native, 'pg-symlinks.json'),
    JSON.stringify([{ source: 'native/lib/libpq.so.5.18', target: 'native/lib/libpq.so.5' }]),
  )
  execFileSync('tar', ['-czf', join(root, 'package.tgz'), '-C', root, 'package'])
  const bytes = await readFile(join(root, 'package.tgz'))
  return { bytes, integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}` }
}

function serving(bytes: Buffer) {
  const asked: string[] = []
  const fetch: typeof globalThis.fetch = (input) => {
    asked.push(input instanceof Request ? input.url : input.toString())
    return Promise.resolve(
      new Response(new Uint8Array(bytes), {
        headers: { 'content-length': String(bytes.length) },
      }),
    )
  }
  return { fetch, asked }
}

const linux = () => {
  const build = buildFor('linux', 'x64')
  if ('unsupported' in build) throw new Error(build.unsupported)
  return build
}

describe('the pinned PostgreSQL', () => {
  it('is the shipped image’s 18.6, from the registry, for macOS and Linux on arm64 and x64', async () => {
    const compose = parse(
      await readFile(new URL('../../compose.yaml', import.meta.url), 'utf8'),
    ) as { services: { db: { image: string } } }
    expect(compose.services.db.image.startsWith(`postgres:${pinned.server}@`)).toBe(true)
    for (const [platform, arch] of [
      ['darwin', 'arm64'],
      ['darwin', 'x64'],
      ['linux', 'x64'],
      ['linux', 'arm64'],
    ] as const) {
      const build = buildFor(platform, arch)
      expect(build).toMatchObject({
        platform: `${platform}-${arch}`,
        server: '18.6',
        url: `https://registry.npmjs.org/@embedded-postgres/${platform}-${arch}/-/${platform}-${arch}-18.6.0-beta.19.tgz`,
      })
      expect((build as { integrity: string }).integrity).toMatch(/^sha512-[A-Za-z0-9+/]{86}==$/)
    }
  })

  it('has a Windows x64 build, warns that it is not tested yet, and has none for other computers', () => {
    expect(buildFor('win32', 'x64')).toMatchObject({
      platform: 'windows-x64',
      url: 'https://registry.npmjs.org/@embedded-postgres/windows-x64/-/windows-x64-18.6.0-beta.19.tgz',
    })
    expect(notTestedOnWindows('win32')).toMatch(/not been tested on Windows yet.*pg_ctl/)
    expect(notTestedOnWindows('linux')).toBeNull()
    const unsupported = (platform: string, arch = 'x64') =>
      (buildFor(platform, arch) as { unsupported?: string }).unsupported
    expect(unsupported('win32', 'arm64')).toContain('no PostgreSQL build for windows-arm64')
    expect(unsupported('freebsd')).toContain('no PostgreSQL build for freebsd-x64')
  })

  it('is kept in the user’s cache, outside any checkout', () => {
    expect(cacheDir({ FOOTNOTE_CACHE_DIR: '/tmp/fn' }, 'darwin', '/Users/a')).toBe('/tmp/fn')
    expect(cacheDir({}, 'darwin', '/Users/a')).toBe('/Users/a/Library/Caches/footnote')
    expect(cacheDir({ XDG_CACHE_HOME: '/x' }, 'linux', '/home/a')).toBe('/x/footnote')
    expect(cacheDir({}, 'linux', '/home/a')).toBe('/home/a/.cache/footnote')
  })
})

describe('the download', () => {
  it('unpacks the package once its digest matches, links its libraries, and is not fetched again', async () => {
    const cache = await mkdtemp(join(scratch, 'cache-'))
    const { bytes, integrity } = await standInPackage()
    const build = { ...linux(), integrity, url: 'https://registry.test/linux-x64.tgz' }
    const said: string[] = []
    const first = serving(bytes)
    const programs = await ensurePrograms(cache, build, {
      fetch: first.fetch,
      say: (line) => said.push(line),
    })
    expect(programs).toEqual({ dir: programsDir(cache, build), server: '18.6', downloaded: true })
    expect(first.asked).toEqual([build.url])
    expect(said).toEqual([
      expect.stringMatching(/^Downloading PostgreSQL 18\.6 for linux-x64 \(0 MB\), once, into /),
    ])
    const link = join(programs.dir, 'lib', 'libpq.so.5')
    expect((await lstat(link)).isSymbolicLink()).toBe(true)
    expect(await readlink(link)).toBe('libpq.so.5.18')
    // Only the unpacked build is left: no tarball, no half made folder.
    expect(await readdir(join(cache, 'postgres'))).toEqual(['18.6.0-beta.19-linux-x64'])

    const again = serving(bytes)
    expect(await ensurePrograms(cache, build, { fetch: again.fetch })).toMatchObject({
      downloaded: false,
    })
    expect(again.asked).toEqual([])
  })

  it('finds the .exe programs of a Windows build', async () => {
    const platform = vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    try {
      const cache = await mkdtemp(join(scratch, 'cache-'))
      const { bytes, integrity } = await standInPackage('18.6', '.exe')
      const build = buildFor('win32', 'x64')
      if ('unsupported' in build) throw new Error(build.unsupported)
      const windows = { ...build, integrity }
      const got = await ensurePrograms(cache, windows, { fetch: serving(bytes).fetch })
      expect(got).toMatchObject({ server: '18.6', downloaded: true })
      expect(programsDir(cache, windows)).toContain('18.6.0-beta.19-windows-x64')
    } finally {
      platform.mockRestore()
    }
  })

  it('unpacks nothing when the digest is not the pinned one', async () => {
    const cache = await mkdtemp(join(scratch, 'cache-'))
    const { bytes } = await standInPackage()
    const build = { ...linux(), url: 'https://registry.test/linux-x64.tgz' }
    await expect(ensurePrograms(cache, build, serving(bytes))).rejects.toThrow(
      /does not match its pinned digest, so nothing was unpacked\. .* gave sha512-.*; the pinned one is sha512-U7sq/,
    )
    expect(await readdir(join(cache, 'postgres'))).toEqual([])
  })

  it('refuses a build whose postgres says another version', async () => {
    const cache = await mkdtemp(join(scratch, 'cache-'))
    const { bytes, integrity } = await standInPackage('17.2')
    const build = { ...linux(), integrity, url: 'https://registry.test/linux-x64.tgz' }
    await expect(ensurePrograms(cache, build, serving(bytes))).rejects.toThrow(
      /says postgres \(PostgreSQL\) 17\.2, not 18\.6/,
    )
  })

  it('refuses a refused download, naming the address and its answer', async () => {
    const cache = await mkdtemp(join(scratch, 'cache-'))
    const fetch: typeof globalThis.fetch = () =>
      Promise.resolve(new Response('gone', { status: 404 }))
    await expect(ensurePrograms(cache, linux(), { fetch })).rejects.toThrow(
      /The download of PostgreSQL 18\.6 failed: https:\/\/registry\.npmjs\.org\/.* answered 404/,
    )
  })
})

describe('what footnote owns', () => {
  const owner: Owner = {
    pid: 4242,
    started: 'Tue Dec  1 18:31:42 2026',
    marker: 'cluster_name=footnote-39eda9d62405',
    port: 55142,
    data: '/c/.footnote/dev/postgres',
    server: '18.6',
  }

  it('is only the recorded process: the same start time and its marker on the command line', () => {
    const line = `/cache/bin/postgres -D ${owner.data} -p 55142 -c ${owner.marker}`
    expect(isOwned({ started: owner.started, command: line }, owner)).toBe(true)
    expect(isOwned(null, owner)).toBe(false)
    expect(isOwned({ started: 'Tue Dec  1 18:31:43 2026', command: line }, owner)).toBe(false)
    expect(
      isOwned({ started: owner.started, command: '/usr/bin/postgres -D /elsewhere' }, owner),
    ).toBe(false)
  })

  /** A stand-in for a PostgreSQL server: a process whose program is named postgres. */
  async function fakeServer(cluster: ReturnType<typeof clusterIn>, args: string[]) {
    const bin = await mkdtemp(join(scratch, 'fake-'))
    const program = join(bin, 'postgres')
    await writeFile(
      program,
      "#!/bin/sh\ntrap 'kill $pid; exit 0' INT TERM\nsleep 30 &\npid=$!\nwait $pid\n",
      { mode: 0o755 },
    )
    const server = spawn(program, args)
    await mkdir(cluster.data, { recursive: true })
    await writeFile(join(cluster.data, 'postmaster.pid'), `${server.pid}\n${cluster.data}\n`)
    return server
  }

  it("calls a server with this checkout's folder and marker orphaned, and stops only that", async () => {
    const cluster = clusterIn(await mkdtemp(join(scratch, 'checkout-')))
    const server = await fakeServer(cluster, ['-D', cluster.data, '-c', cluster.marker])
    const exited = new Promise((done) => server.once('exit', done))
    try {
      expect(await inspect(cluster)).toMatchObject({ state: 'orphaned', pid: server.pid })
      expect(await stop(cluster, { timeoutMs: 5_000 })).toMatchObject({
        was: 'running',
        pid: server.pid,
        orphaned: true,
      })
      await exited
    } finally {
      server.kill()
    }
  })

  it('treats a server that ends before the signal arrives as stopped', async () => {
    const cluster = clusterIn(await mkdtemp(join(scratch, 'checkout-')))
    const server = await fakeServer(cluster, ['-D', cluster.data, '-c', cluster.marker])
    const exited = new Promise((done) => server.once('exit', done))
    const real = process.kill.bind(process)
    const kill = vi.spyOn(process, 'kill').mockImplementation((pid, signal) => {
      real(pid, signal)
      throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' })
    })
    try {
      expect(await stop(cluster, { timeoutMs: 5_000 })).toMatchObject({
        was: 'running',
        pid: server.pid,
      })
      await exited
    } finally {
      kill.mockRestore()
      server.kill()
    }
  })

  it('leaves a server on its folder without its marker foreign, and never signals it', async () => {
    const cluster = clusterIn(await mkdtemp(join(scratch, 'checkout-')))
    const server = await fakeServer(cluster, ['-D', cluster.data])
    try {
      expect(await inspect(cluster)).toMatchObject({ state: 'foreign', pid: server.pid })
      await expect(stop(cluster)).rejects.toThrow(/footnote did not start/)
      expect(server.exitCode).toBeNull()
      expect(server.signalCode).toBeNull()
    } finally {
      server.kill()
    }
  })

  it('reads a start record whose command is gone as stopped, and clears it', async () => {
    const cluster = clusterIn(await mkdtemp(join(scratch, 'checkout-')))
    const gone = spawn('true')
    await new Promise((done) => gone.once('exit', done))
    await mkdir(cluster.home, { recursive: true })
    await writeFile(
      cluster.owner,
      JSON.stringify({
        starting: true,
        pid: gone.pid,
        started: 'Tue Dec  1 18:31:42 2026',
        marker: cluster.marker,
        port: 55000,
        data: cluster.data,
      }),
    )
    expect(await inspect(cluster)).toEqual({ state: 'stopped', stale: null })
    expect(await stop(cluster)).toEqual({ was: 'stopped', cleared: null })
    await expect(readFile(cluster.owner)).rejects.toThrow()
  })

  it('reads a start record whose command still runs as starting, and does not touch it', async () => {
    const cluster = clusterIn(await mkdtemp(join(scratch, 'checkout-')))
    const me = await processInfo(process.pid)
    await mkdir(cluster.home, { recursive: true })
    await writeFile(
      cluster.owner,
      JSON.stringify({
        starting: true,
        pid: process.pid,
        started: me!.started,
        marker: cluster.marker,
        port: 55000,
        data: cluster.data,
      }),
    )
    expect(await inspect(cluster)).toEqual({ state: 'starting', pid: process.pid })
    await expect(stop(cluster)).rejects.toThrow(/is starting this checkout's PostgreSQL/)
  })

  it('stops a server it just started, and drops its record, when it cannot find the process to record', async () => {
    const checkout = await mkdtemp(join(scratch, 'checkout-'))
    const cluster = clusterIn(checkout)
    const dir = await mkdtemp(join(scratch, 'programs-'))
    await mkdir(join(dir, 'bin'))
    await writeFile(
      join(dir, 'bin', 'pg_ctl'),
      `#!/bin/sh\necho "$1" >> ${JSON.stringify(join(dir, 'calls'))}\n`,
      { mode: 0o755 },
    )
    await mkdir(cluster.data, { recursive: true })
    await writeFile(join(cluster.data, 'PG_VERSION'), '18\n')
    await writeFile(cluster.password, 'secret\n')
    await expect(start(cluster, { dir, server: '18.6' })).rejects.toThrow(
      /could not be found to record it, so it was stopped again/,
    )
    expect((await readFile(join(dir, 'calls'), 'utf8')).trim().split('\n')).toEqual([
      'start',
      'stop',
    ])
    await expect(readFile(cluster.owner)).rejects.toThrow()
  })

  it('lets exactly one of two starts racing on a fresh checkout make the cluster', async () => {
    const checkout = await mkdtemp(join(scratch, 'checkout-'))
    const cluster = clusterIn(checkout)
    const dir = await mkdtemp(join(scratch, 'programs-'))
    await mkdir(join(dir, 'bin'))
    await writeFile(join(dir, 'bin', 'pg_ctl'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
    await writeFile(
      join(dir, 'bin', 'initdb'),
      `#!/bin/sh\necho "$2" >> ${JSON.stringify(join(dir, 'initdb-calls'))}\nsleep 0.3\nmkdir -p "$2"\necho 18 > "$2/PG_VERSION"\n`,
      { mode: 0o755 },
    )
    const [first, second] = await Promise.allSettled([
      start(cluster, { dir, server: '18.6' }),
      start(cluster, { dir, server: '18.6' }),
    ])
    const reasons = [first, second].map((outcome) =>
      outcome.status === 'rejected' ? String((outcome.reason as Error).message) : '',
    )
    expect(
      reasons.filter((reason) => /is starting this checkout's PostgreSQL/.test(reason)),
    ).toHaveLength(1)
    expect(reasons.filter((reason) => /could not be found to record it/.test(reason))).toHaveLength(
      1,
    )
    expect((await readFile(join(dir, 'initdb-calls'), 'utf8')).trim().split('\n')).toHaveLength(1)
    expect(await readdir(cluster.home)).not.toContain('postgres.owner.json')
  })

  it('keeps one port per checkout, the same each time, from 54320 to 55319', () => {
    const a = firstPort(clusterIn('/work/a'))
    expect(a).toBe(firstPort(clusterIn('/work/a')))
    expect(a).toBeGreaterThanOrEqual(54320)
    expect(a).toBeLessThanOrEqual(55319)
    expect(clusterIn('/work/a').marker).not.toBe(clusterIn('/work/b').marker)
  })

  it('finds a port held by another program, and a free one', async () => {
    const server = createServer()
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    const port = (server.address() as { port: number }).port
    expect(await portFree(port)).toBe(false)
    await new Promise((done) => server.close(done))
    expect(await portFree(port)).toBe(true)
  })

  it('never stops a process whose id a crashed run recorded, and clears what that run left', async () => {
    const checkout = await mkdtemp(join(scratch, 'checkout-'))
    const cluster = clusterIn(checkout)
    const sleeper = spawn('sleep', ['30'])
    try {
      const pid = sleeper.pid!
      expect((await processInfo(pid))?.command).toContain('sleep')
      await mkdir(cluster.data, { recursive: true })
      await writeFile(join(cluster.data, 'postmaster.pid'), `${pid}\n${cluster.data}\n`)
      await writeFile(cluster.owner, JSON.stringify({ ...owner, pid, marker: cluster.marker }))
      expect(await inspect(cluster)).toMatchObject({ state: 'stopped', stale: { pid } })

      expect(await stop(cluster)).toMatchObject({ was: 'stopped', cleared: { pid } })
      expect(sleeper.exitCode).toBeNull()
      expect(await processInfo(pid)).not.toBeNull()
      expect(await readdir(cluster.data)).toEqual([])
      expect(await readdir(cluster.home)).toEqual(['postgres'])
    } finally {
      sleeper.kill()
    }
  })

  it('takes a process with no such id for none', async () => {
    expect(await processInfo(0)).toBeNull()
    expect(await processInfo(2 ** 22 + 1)).toBeNull()
  })
})

describe('footnote doctor', () => {
  const base = async () => {
    const checkout = await mkdtemp(join(scratch, 'checkout-'))
    await writeFile(join(checkout, '.nvmrc'), '26\n')
    const cluster = clusterIn(checkout)
    // Keep a port that is free now, so the port check never depends on what else listens.
    const holder = createServer()
    await new Promise<void>((done) => holder.listen(0, '127.0.0.1', done))
    const port = (holder.address() as { port: number }).port
    await new Promise((done) => holder.close(done))
    await mkdir(cluster.home, { recursive: true })
    await writeFile(cluster.settings, JSON.stringify({ port }))
    return {
      checkout,
      cluster,
      cache: await mkdtemp(join(scratch, 'cache-')),
      node: '26.0.0',
      platform: 'linux',
      arch: 'x64',
      uid: 501,
    }
  }

  it('gives one line per check, and fails the programs until they are downloaded', async () => {
    const input = await base()
    const lines = await doctor(input)
    expect(lines.map((line) => [line.check, line.ok])).toEqual([
      ['node', true],
      ['postgres', false],
      ['port', true],
      ['folder', true],
      ['database', true],
      ['disk', true],
    ])
    const text = describeDoctor(lines)
    expect(text[0]).toBe('ok    Node         26.0.0 (.nvmrc asks for 26)')
    expect(text[1]).toMatch(
      /^fail {2}PostgreSQL {3}18\.6: not downloaded yet \(.*\)\. footnote db start downloads it once$/,
    )
    expect(text.at(-1)).toBe('1 of 6 checks failed.')
  })

  it('fails an older Node and root, saying what to do', async () => {
    const input = await base()
    const old = await doctor({ ...input, node: '22.11.0' })
    expect(old[0]).toEqual({
      check: 'node',
      ok: false,
      said: '22.11.0, but .nvmrc asks for 26: install Node 26',
    })
    const root = await doctor({ ...input, uid: 0 })
    expect(root[1]).toMatchObject({ check: 'postgres', ok: false })
    expect(root[1]!.said).toContain('does not run as root')
  })

  it('shows Windows as a warning, not a failure, and the line is absent elsewhere', async () => {
    const input = await base()
    const win = await doctor({ ...input, platform: 'win32', arch: 'x64' })
    expect(win[1]).toMatchObject({ check: 'platform', ok: true, warning: true })
    const text = describeDoctor(win)
    expect(text[1]).toMatch(/^warn {2}Windows {6}not tested yet\./)
    expect(text.at(-1)).toBe('1 of 7 checks failed.')
    expect((await doctor(input)).some((line) => line.check === 'platform')).toBe(false)
  })

  it('fails the port when another program holds the one this checkout keeps', async () => {
    const input = await base()
    const server = createServer()
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    const port = (server.address() as { port: number }).port
    try {
      await mkdir(input.cluster.home, { recursive: true })
      await writeFile(input.cluster.settings, JSON.stringify({ port }))
      const lines = await doctor(input)
      expect(lines[2]).toEqual({
        check: 'port',
        ok: false,
        said: `${port} on 127.0.0.1, this checkout's, is in use by another program: free it, or keep another with footnote db start --port <port>`,
      })
    } finally {
      await new Promise((done) => server.close(done))
    }
  })

  it('says the marker matches by default, and verifies every file only on --verify', async () => {
    const input = await base()
    const { bytes, integrity } = await standInPackage()
    const build = { ...linux(), integrity, url: 'https://registry.test/linux-x64.tgz' }
    await ensurePrograms(input.cache, build, { fetch: serving(bytes).fetch })
    const pinnedBuild = buildFor('linux', 'x64') as typeof build
    const real = programsDir(input.cache, pinnedBuild)
    const marker = JSON.parse(await readFile(join(real, 'footnote-build.json'), 'utf8')) as Record<
      string,
      unknown
    >
    await writeFile(
      join(real, 'footnote-build.json'),
      JSON.stringify({ ...marker, integrity: pinnedBuild.integrity }),
    )
    const plain = await doctor(input)
    expect(plain[1]).toMatchObject({ ok: true })
    expect(plain[1]!.said).toContain('install marker matches the pinned build')
    expect(plain[1]!.said).not.toContain('digest verified')
    const good = await doctor({ ...input, verify: true })
    expect(good[1]).toMatchObject({ ok: true })
    expect(good[1]!.said).toContain('digest verified')

    await writeFile(join(real, 'bin', 'initdb'), '#!/bin/sh\necho tampered\n')
    const changed = await doctor({ ...input, verify: true })
    expect(changed[1]).toMatchObject({ ok: false })
    expect(changed[1]!.said).toContain('bin/initdb has changed')
    expect((await doctor(input))[1]!.said).not.toContain('digest verified')

    await rm(join(real, 'pg-symlinks.json'))
    await writeFile(join(real, 'bin', 'extra'), 'x')
    const lost = await doctor({ ...input, verify: true })
    expect(lost[1]!.said).toContain('pg-symlinks.json is missing')
    expect(lost[1]!.said).toContain('bin/extra is not part of the build')
  })

  it('reads only: it makes no folder and keeps no port', async () => {
    const input = await base()
    const before = await readdir(input.checkout)
    const home = await readdir(input.cluster.home)
    await doctor(input)
    expect(await readdir(input.checkout)).toEqual(before)
    expect(await readdir(input.cluster.home)).toEqual(home)
    expect(await readdir(input.cache)).toEqual([])
  })
})

describe('footnote db, as typed', () => {
  const io = (checkout: string, extra: { ask?: (q: string) => Promise<string> } = {}) => {
    const out: string[] = []
    const err: string[] = []
    return {
      out,
      err,
      io: {
        stdout: (text: string) => out.push(text),
        stderr: (text: string) => err.push(text),
        env: { FOOTNOTE_CACHE_DIR: join(checkout, 'cache') },
        checkout,
        ...extra,
      },
    }
  }

  it('refuses wrong usage with exit status 2', async () => {
    const checkout = await mkdtemp(join(scratch, 'checkout-'))
    for (const argv of [
      ['db'],
      ['db', 'restart'],
      ['db', 'start', 'now'],
      ['db', 'start', '--port', '80'],
      ['db', 'stop', '--port', '55000'],
      ['doctor', 'now'],
      ['db', 'status', '--verify'],
      ['verify', 'file.json', '--verify'],
    ]) {
      const t = io(checkout)
      expect(await run(argv, t.io), argv.join(' ')).toBe(2)
    }
  })

  it('warns on Windows that it is not tested yet, and goes on', async () => {
    const platform = vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    const arch = vi.spyOn(process, 'arch', 'get').mockReturnValue('x64')
    try {
      const checkout = await mkdtemp(join(scratch, 'checkout-'))
      const status = io(checkout)
      expect(await run(['db', 'status'], status.io)).toBe(1)
      expect(status.err.join('')).toMatch(
        /^Warning: footnote db has not been tested on Windows yet/,
      )
      expect(status.out.join('')).toMatch(/is not running/)
    } finally {
      platform.mockRestore()
      arch.mockRestore()
    }
  })

  it('says it is not running, and that a stop had nothing to stop', async () => {
    const checkout = await mkdtemp(join(scratch, 'checkout-'))
    const status = io(checkout)
    expect(await run(['db', 'status'], status.io)).toBe(1)
    expect(status.out.join('')).toMatch(
      /^This checkout's PostgreSQL is not running\. footnote db start starts it on 127\.0\.0\.1:\d+\.\n$/,
    )
    const stopped = io(checkout)
    expect(await run(['db', 'stop'], stopped.io)).toBe(0)
    expect(stopped.out.join('')).toBe("This checkout's PostgreSQL was not running.\n")
  })

  it('deletes nothing on reset without a yes', async () => {
    const checkout = await mkdtemp(join(scratch, 'checkout-'))
    const cluster = clusterIn(checkout)
    await mkdir(cluster.data, { recursive: true })
    await writeFile(join(cluster.data, 'PG_VERSION'), '18\n')

    const unattended = io(checkout)
    expect(await run(['db', 'reset'], unattended.io)).toBe(2)
    expect(unattended.err.join('')).toContain('run it at a terminal to say yes, or pass --yes')

    const asked: string[] = []
    const declined = io(checkout, {
      ask: (question) => (asked.push(question), Promise.resolve('no')),
    })
    expect(await run(['db', 'reset'], declined.io)).toBe(1)
    expect(asked).toEqual([
      `This deletes ${cluster.data}, every database in it. Type yes to go on: `,
    ])
    expect(declined.out.join('')).toBe('Nothing was deleted.\n')
    expect(await readdir(cluster.data)).toEqual(['PG_VERSION'])

    const yes = io(checkout, { ask: () => Promise.resolve('yes') })
    expect(await run(['db', 'reset'], yes.io)).toBe(0)
    expect(yes.err.join('')).toBe(`Deleted ${cluster.data}.\n`)
    await expect(readdir(cluster.data)).rejects.toThrow()
  })

  it('prints no secret from the environment', async () => {
    const checkout = await mkdtemp(join(scratch, 'checkout-'))
    const t = io(checkout)
    t.io.env = {
      ...t.io.env,
      DATABASE_URL: 'postgres://u:s3cret-pass@db/x',
      OPENAI_API_KEY: 'sk-s3cret',
    } as typeof t.io.env
    await run(['doctor', '--json'], t.io)
    await run(['db', 'status'], t.io)
    expect([...t.out, ...t.err].join('')).not.toMatch(/s3cret/)
  })
})
