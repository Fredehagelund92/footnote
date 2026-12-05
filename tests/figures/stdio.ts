/**
 * The figures MCP on stdio, as an agent starts it: `npm run figures:mcp`, or the line
 * `npm run figures:connect` adds to Claude Code. Its data runs to yesterday.
 */
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { createFiguresServer } from './server.ts'

serveStdio(() => createFiguresServer())
