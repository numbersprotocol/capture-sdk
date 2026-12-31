/**
 * getSeal against a local HTTP server, using the fixtures shared with the Python SDK.
 */

import { readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AuthenticationError,
  Capture,
  CaptureError,
  NetworkError,
  NotFoundError,
  PermissionError,
  ValidationError,
} from './index.js'
import type { SealEvidence } from './index.js'

type Json = Record<string, unknown>
const fixtures = JSON.parse(
  readFileSync(new URL('../../fixtures/seal-evidence.json', import.meta.url), 'utf8')
) as {
  not_found: Json
  unavailable: Json
  cases: { name: string; ref: string; owner_only: boolean; body: Json }[]
  valid_refs: string[]
  invalid_refs: string[]
}
const OWNER = 'synthetic-owner-token'

/** Converts keys back to the API names, so every field is compared with the fixture. */
function toApiNames(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toApiNames)
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`),
      toApiNames(item),
    ])
  )
}

describe('getSeal', () => {
  let server: Server
  let baseUrl: string
  let requests: { method?: string; url?: string; authorization?: string; body: string }[]
  let reply: (request: IncomingMessage, response: ServerResponse) => void

  function send(response: ServerResponse, status: number, body: unknown) {
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(typeof body === 'string' ? body : JSON.stringify(body))
  }

  beforeEach(async () => {
    requests = []
    reply = (request, response) => {
      const found = fixtures.cases.find((item) => request.url === `/api/v3/seals/${item.ref}/`)
      const visible =
        found && (!found.owner_only || request.headers.authorization === `token ${OWNER}`)
      if (visible) send(response, 200, found.body)
      else send(response, 404, fixtures.not_found)
    }
    server = createServer(async (request, response) => {
      let body = ''
      for await (const chunk of request) body += chunk
      const { method, url, headers } = request
      requests.push({ method, url, authorization: headers.authorization, body })
      reply(request, response)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v3`
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await new Promise((resolve) => {
      server.close(resolve)
      server.closeAllConnections()
    })
  })

  const client = (token = OWNER) => new Capture({ token, baseUrl })
  const failure = (ref = 'bafkrei-x'): Promise<unknown> =>
    client().getSeal(ref).then(
      () => expect.fail('expected an error'),
      (error: unknown) => error
    )

  it.each(fixtures.cases)('returns every field unchanged: $name', async ({ ref, body }) => {
    const seal: SealEvidence = await client().getSeal(ref)
    expect(toApiNames(seal)).toStrictEqual(body)
    expect(requests).toStrictEqual([
      { method: 'GET', url: `/api/v3/seals/${ref}/`, authorization: `token ${OWNER}`, body: '' },
    ])
  })

  it('reports a private asset of someone else as not found', async () => {
    const ref = fixtures.cases.find((item) => item.owner_only)!.ref
    await expect(client('synthetic-other-token').getSeal(ref)).rejects.toThrow(NotFoundError)
  })

  it.each(fixtures.valid_refs)('sends a valid ref as one path segment: %s', async (ref) => {
    reply = (_, response) => send(response, 200, fixtures.cases[0].body)
    await client().getSeal(ref)
    expect(requests.map((item) => item.url)).toStrictEqual([`/api/v3/seals/${ref}/`])
  })

  it.each([...fixtures.invalid_refs, null, undefined, 1, ['a'], {}])(
    'rejects an invalid ref without a request: %j',
    async (ref) => {
      await expect(client().getSeal(ref as string)).rejects.toThrow(ValidationError)
      expect(requests).toStrictEqual([])
    }
  )

  it.each([
    [401, AuthenticationError],
    [403, PermissionError],
    [404, NotFoundError],
    [500, NetworkError],
    [503, NetworkError],
  ])('keeps the SDK error for HTTP %i', async (status, type) => {
    reply = (_, response) => send(response, status, fixtures.unavailable)
    const error = await failure()
    expect(error).toBeInstanceOf(type)
    expect((error as CaptureError).statusCode).toBe(status)
  })

  it('keeps the status when an error body is not JSON', async () => {
    reply = (_, response) => send(response, 503, '<html>')
    expect(await failure()).toMatchObject({ code: 'NETWORK_ERROR', statusCode: 503 })
  })

  it.each(['', '<html></html>', '{"status": "sealed"', 'NaN'])(
    'rejects a successful response that is not JSON: %j',
    async (text) => {
      reply = (_, response) => send(response, 200, text)
      const error = await failure()
      expect(error).toBeInstanceOf(NetworkError)
      expect(error).toMatchObject({ message: 'Invalid seal response: not JSON' })
    }
  )

  it.each([null, [], {}, 'sealed', fixtures.not_found])(
    'rejects JSON that is not seal evidence: %j',
    async (value) => {
      reply = (_, response) => send(response, 200, JSON.stringify(value))
      expect(await failure()).toBeInstanceOf(NetworkError)
    }
  )

  it('rejects a response with any field missing or of the wrong type', async () => {
    const [{ body }] = fixtures.cases
    const paths: (string | number)[][] = []
    const walk = (value: unknown, path: (string | number)[]) => {
      if (path.length) paths.push(path)
      if (Array.isArray(value)) value.forEach((item, index) => walk(item, [...path, index]))
      else if (typeof value === 'object' && value !== null)
        Object.entries(value).forEach(([key, item]) => walk(item, [...path, key]))
    }
    walk(body, [])
    expect(paths.length).toBeGreaterThan(35)
    for (const path of paths) {
      for (const change of ['missing', 'object', 'boolean']) {
        const copy = structuredClone(body)
        const parent = path.slice(0, -1).reduce<any>((value, key) => value[key], copy)
        const key = path.at(-1)!
        if (change === 'object') parent[key] = { unexpected: true }
        else if (change === 'boolean') {
          if (typeof parent[key] === 'boolean') continue
          parent[key] = true
        } else if (Array.isArray(parent)) continue
        else delete parent[key]
        reply = (_, response) => send(response, 200, copy)
        expect(await failure(), `${path.join('.')} ${change}`).toBeInstanceOf(NetworkError)
      }
    }
  })

  it.each([true, false, null])('keeps c2pa.present as reported: %j', async (present) => {
    const [{ body }] = fixtures.cases
    reply = (_, response) =>
      send(response, 200, { ...body, c2pa: { present, cert_sha256: null } })
    const seal = await client().getSeal('bafkrei-x')
    expect(seal.c2pa).toStrictEqual({ present, certSha256: null })
  })

  it.each([{}, { present: 'false' }, { present: '' }, { present: 0 }, { present: [] }])(
    'rejects a missing or mistyped c2pa.present: %j',
    async (c2pa) => {
      const [{ body }] = fixtures.cases
      reply = (_, response) =>
        send(response, 200, { ...body, c2pa: { cert_sha256: null, ...c2pa } })
      const error = await failure()
      expect(error).toBeInstanceOf(NetworkError)
      expect(error).toMatchObject({ message: 'Invalid seal response: c2pa.present' })
    }
  )

  it('reports a dropped connection as a network error', async () => {
    reply = (request) => request.socket.destroy()
    const error = (await failure()) as NetworkError
    expect(error).toBeInstanceOf(NetworkError)
    expect(error.statusCode).toBe(0)
    expect(error.cause).toBeInstanceOf(TypeError)
  })

  it('reports a timeout from fetch as a network error', async () => {
    const timeout = new DOMException('timed out', 'TimeoutError')
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(timeout)
    expect(await failure()).toMatchObject({
      code: 'NETWORK_ERROR',
      statusCode: 0,
      cause: timeout,
    })
  })
})
