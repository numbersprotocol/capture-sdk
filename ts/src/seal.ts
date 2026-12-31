import { NetworkError, ValidationError } from './errors.js'
import type { SealCommit, SealEvidence } from './types.js'

type Fields = Record<string, unknown>

/**
 * Checks a Nid or SHA-256 before it becomes a single URL path segment.
 * Whether a Nid exists is decided by the service, not here.
 * @internal
 */
export function checkSealRef(ref: unknown): string {
  if (typeof ref !== 'string' || !ref) {
    throw new ValidationError('ref is required')
  }
  if (!/^[A-Za-z0-9_-]{1,255}$/.test(ref)) {
    throw new ValidationError('ref must be a Nid or a SHA-256 hex digest')
  }
  // Nids are never pure hex, so this is a truncated or padded digest.
  if (/^[0-9a-fA-F]+$/.test(ref) && ref.length !== 64) {
    throw new ValidationError('a SHA-256 ref must have 64 hex characters')
  }
  return ref
}

function invalid(path: string): NetworkError {
  return new NetworkError(`Invalid seal response: ${path}`)
}

function object(value: unknown, path: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid(path)
  return value as Fields
}

function array(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw invalid(path)
  return value
}

function string(value: unknown, path: string): string {
  if (typeof value !== 'string') throw invalid(path)
  return value
}

function boolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') throw invalid(path)
  return value
}

function integer(value: unknown, path: string): number {
  if (!Number.isSafeInteger(value)) throw invalid(path)
  return value as number
}

/** Null is a valid value; a missing field is not. */
function nullable<T>(
  read: (value: unknown, path: string) => T,
  value: unknown,
  path: string
): T | null {
  return value === null ? null : read(value, path)
}

function toCommit(value: unknown, index: number): SealCommit {
  const path = `commits[${index}]`
  const row = object(value, path)
  return {
    chainId: nullable(integer, row.chain_id, `${path}.chain_id`),
    contract: nullable(string, row.contract, `${path}.contract`),
    tx: nullable(string, row.tx, `${path}.tx`),
    block: nullable(integer, row.block, `${path}.block`),
    recorder: nullable(string, row.recorder, `${path}.recorder`),
    status: string(row.status, `${path}.status`),
  }
}

/**
 * Converts the API response to SealEvidence.
 * An incomplete response is an error, so it can never look like empty evidence.
 * @internal
 */
export function toSealEvidence(response: unknown): SealEvidence {
  const body = object(response, 'body')
  const match = object(body.match, 'match')
  const asset = object(body.asset, 'asset')
  const tree = nullable(object, body.asset_tree, 'asset_tree')
  const c2pa = object(body.c2pa, 'c2pa')
  const source = object(body.source_signature, 'source_signature')
  return {
    status: string(body.status, 'status'),
    match: {
      input: string(match.input, 'match.input'),
      role: string(match.role, 'match.role'),
    },
    asset: {
      nid: string(asset.nid, 'asset.nid'),
      sha256: string(asset.sha256, 'asset.sha256'),
      mime: string(asset.mime, 'asset.mime'),
      url: nullable(string, asset.url, 'asset.url'),
      public: boolean(asset.public, 'asset.public'),
    },
    assetTree: tree && {
      cid: string(tree.cid, 'asset_tree.cid'),
      sha256: string(tree.sha256, 'asset_tree.sha256'),
      json: string(tree.json, 'asset_tree.json'),
      signature: string(tree.signature, 'asset_tree.signature'),
    },
    c2pa: {
      present: nullable(boolean, c2pa.present, 'c2pa.present'),
      certSha256: nullable(string, c2pa.cert_sha256, 'c2pa.cert_sha256'),
    },
    sourceSignature: { status: string(source.status, 'source_signature.status') },
    commits: array(body.commits, 'commits').map(toCommit),
    legacy: boolean(body.legacy, 'legacy'),
    redactedFields: array(body.redacted_fields, 'redacted_fields').map((name, index) =>
      string(name, `redacted_fields[${index}]`)
    ),
  }
}
