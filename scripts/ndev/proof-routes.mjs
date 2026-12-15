import { existsSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'

import { checked, CliError } from './common.mjs'
import { devServers } from './dev-servers.mjs'

const ROUTE_LIMIT = 200
const PAGE_EXTENSION = /\.(tsx|ts|jsx|js|mdx)$/
const APP_PAGE = /(^|\/)page\.(tsx|ts|jsx|js|mdx)$/
const PAGES_SPECIAL = /^(_app|_document|_error|404|500)$/

export function routeProblem(route) {
  if (typeof route !== 'string') return `the route ${JSON.stringify(route)} must be a string such as "/settings"`
  if (!route.startsWith('/') || route.startsWith('//')) return `the route ${JSON.stringify(route)} must start with "/" and name a path on the dev server, such as "/settings", not a URL`
  if (route.includes('\\')) return `the route ${JSON.stringify(route)} has a backslash; use "/" for path segments`
  if (route.length > ROUTE_LIMIT) return `the route ${JSON.stringify(route.slice(0, 40))}… is longer than ${ROUTE_LIMIT} characters`
  if (/[\s\p{Cc}]/u.test(route)) return `the route ${JSON.stringify(route)} has a space or control character; encode it, such as %20`
  if (route.includes('#')) return `the route ${JSON.stringify(route)} has a "#"; give the path without the fragment`
  if (route.split('?')[0].split('/').some(segment => segment === '..' || segment === '.')) return `the route ${JSON.stringify(route)} has a "." or ".." segment; give the path as the browser shows it`
  const dynamic = route.match(/\[[^\]]*\]/)
  if (dynamic) return `the route ${JSON.stringify(route)} has the dynamic segment ${dynamic[0]}; put a real value in its place, such as /posts/1`
  return undefined
}

function frameworkOf(root, cwd) {
  const file = join(root, cwd, 'package.json')
  if (!existsSync(file)) return null
  let manifest
  try {
    manifest = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw new CliError(1, `${file} is not valid JSON: ${error.message}`, { repair: `Fix ${file}.` })
  }
  const deps = { ...manifest.dependencies, ...manifest.devDependencies }
  return deps.next ? 'next' : null
}

function appRoute(relative) {
  const segments = relative.split('/').slice(0, -1)
  if (segments.some(segment => segment.startsWith('_') || segment.startsWith('(.'))) return null
  const kept = segments.filter(segment => !(segment.startsWith('(') && segment.endsWith(')')) && !segment.startsWith('@'))
  return `/${kept.join('/')}`
}

function pagesRoute(relative) {
  const path = relative.replace(PAGE_EXTENSION, '')
  const segments = path.split('/')
  if (segments[0] === 'api' || PAGES_SPECIAL.test(segments.at(-1))) return null
  if (segments.at(-1) === 'index') segments.pop()
  return `/${segments.join('/')}`
}

function nextPages(cwd, files) {
  const pages = []
  for (const dir of ['app', 'src/app']) {
    const prefix = posix.join(cwd, dir) + '/'
    for (const file of files.filter(file => file.startsWith(prefix) && APP_PAGE.test(file))) {
      const route = appRoute(file.slice(prefix.length))
      if (route) pages.push({ route, file, folder: posix.dirname(file) })
    }
  }
  for (const dir of ['pages', 'src/pages']) {
    const prefix = posix.join(cwd, dir) + '/'
    for (const file of files.filter(file => file.startsWith(prefix) && PAGE_EXTENSION.test(file))) {
      const route = pagesRoute(file.slice(prefix.length))
      if (route) pages.push({ route, file, folder: null })
    }
  }
  return pages
}

export function changedFiles(root, base) {
  return checked('git', ['-C', root, 'diff', '--name-only', '--no-renames', '-z', `${base}...HEAD`], { repair: `git -C ${root} fetch origin ${base}` }).split('\0').filter(Boolean)
}

export function serverNames(servers, names) {
  const listed = Object.keys(servers)
  const unknown = (names ?? []).filter(name => !listed.includes(name))
  if (unknown.length > 0) {
    throw new CliError(2, `No dev server is named ${unknown.join(', ')} in .ndev.json. Listed: ${listed.join(', ') || 'none'}.`, {
      repair: 'Pass a listed server, or add it under "devServers" in .ndev.json.',
    })
  }
  return names ?? listed
}

export function routes(root, values = {}) {
  const { servers } = devServers(root)
  const names = serverNames(servers, values.servers?.split(',').map(name => name.trim()).filter(Boolean))
  const files = checked('git', ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { repair: `Run git ls-files in ${root} to see the fault.` }).split('\0').filter(Boolean)
  const changed = values.base ? changedFiles(root, values.base) : null
  const found = names.map(name => {
    const server = servers[name]
    const cwd = posix.normalize(server.cwd ?? '.').replace(/\/+$/, '')
    const framework = frameworkOf(root, cwd)
    const inServer = file => cwd === '.' || file.startsWith(`${cwd}/`)
    const pages = (framework === 'next' ? nextPages(cwd === '.' ? '' : cwd, files) : [])
      .map(page => ({
        route: page.route, file: page.file, dynamic: page.route.includes('['),
        ...(changed ? { changed: changed.some(file => file === page.file || (page.folder && posix.dirname(file) === page.folder)) } : {}),
      }))
      .sort((a, b) => a.route.localeCompare(b.route))
    return { name, cwd, framework, hints: server.routes ?? [], pages, ...(changed ? { changed: changed.filter(inServer) } : {}) }
  })
  const lines = found.map(server => [
    `${server.name} (${server.framework ?? 'no known framework'}, ${server.cwd}): hints ${server.hints.join(', ') || 'none'}.`,
    ...server.pages.map(page => `  ${page.route}  ${page.file}${page.changed ? '  changed' : ''}`),
  ].join('\n'))
  return { servers: found, text: lines.join('\n') }
}
