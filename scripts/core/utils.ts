import { AxiosProxyConfig } from 'axios'
import { URL, fileURLToPath } from 'node:url'
import path from 'node:path'

export function parseProxy(string: string): AxiosProxyConfig {
  const parsed = new URL(string)

  const proxy: AxiosProxyConfig = {
    protocol: parsed.protocol.replace(':', ''),
    host: parsed.hostname,
    port: parsed.port ? parseInt(parsed.port) : 8080
  }

  if (parsed.username || parsed.password) {
    proxy.auth = { username: parsed.username, password: parsed.password }
  }

  return proxy
}

export async function loadJs(filepath: string) {
  const resolvedPath = filepath.startsWith('file://')
    ? fileURLToPath(filepath)
    : path.resolve(filepath)

  const mod = require(resolvedPath)

  return mod.default || mod
}

export function parseNumber(value: string): number {
  return parseInt(value)
}

export function parseList(value: string): string[] {
  return value.split(',')
}

export function parseBoolean(value: string | boolean | undefined): boolean {
  if (value === undefined) return true
  if (typeof value === 'boolean') return value
  if (typeof value === 'string' && value.toLowerCase() === 'true') return true

  return false
}

export function parseBooleanOrString(value: string | boolean): string | boolean {
  if (value === undefined) return true
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    const normalized = value.toLowerCase()
    if (normalized === 'true') return true
    if (normalized === 'false') return false
  }

  return value
}
