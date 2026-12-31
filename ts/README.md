# Capture SDK (TypeScript)

TypeScript SDK for the [Numbers Protocol](https://numbersprotocol.io/) Capture API. Register and manage digital assets with blockchain-backed provenance.

## Installation

```bash
npm install @numbersprotocol/capture-sdk
```

## Quick Start

```typescript
import { Capture } from '@numbersprotocol/capture-sdk'

// Initialize client
const capture = new Capture({ token: 'your-api-token' })

// Register an asset
const asset = await capture.register('./photo.jpg', { caption: 'My photo' })
console.log('Registered:', asset.nid)

// Retrieve asset
const retrieved = await capture.get(asset.nid)
console.log('Filename:', retrieved.filename)

// Update metadata
const updated = await capture.update(asset.nid, {
  caption: 'Updated caption',
  commitMessage: 'Fixed typo',
})

// Get commit history
const history = await capture.getHistory(asset.nid)
for (const commit of history) {
  console.log('Action:', commit.action, 'Author:', commit.author)
}

// Get merged provenance data
const tree = await capture.getAssetTree(asset.nid)
console.log('Creator:', tree.creatorName)
```

## File Input Types

The SDK accepts multiple file input formats:

```typescript
// Node.js: File path
const asset = await capture.register('./photo.jpg')

// Browser: File input
const asset = await capture.register(fileInput.files[0])

// Browser: Blob
const asset = await capture.register(blob, { filename: 'photo.jpg' })

// Universal: Uint8Array
const asset = await capture.register(uint8Array, { filename: 'photo.jpg' })
```

## Optional Signing

For cryptographic signing of assets using EIP-191:

```typescript
const asset = await capture.register('./photo.jpg', {
  sign: { privateKey: '0x...your-private-key' },
})
```

## API Reference

### `new Capture(options)`

| Option | Type | Description |
|--------|------|-------------|
| `token` | `string` | API authentication token (required) |
| `testnet` | `boolean` | Use testnet (default: false) |
| `baseUrl` | `string` | Custom API URL |

### `capture.register(file, options?)`

| Option | Type | Description |
|--------|------|-------------|
| `filename` | `string` | Required for binary input |
| `caption` | `string` | Asset description |
| `headline` | `string` | Title (max 25 chars) |
| `publicAccess` | `boolean` | IPFS pinning (default: true) |
| `sign` | `{ privateKey: string }` | Signing configuration |

### `capture.update(nid, options)`

| Option | Type | Description |
|--------|------|-------------|
| `caption` | `string` | Updated description |
| `headline` | `string` | Updated title |
| `commitMessage` | `string` | Change description |
| `customMetadata` | `object` | Custom fields |

### `capture.get(nid)`

Retrieve a single asset by NID.

### `capture.getSeal(ref)`

Get the seal evidence of a file.

```typescript
const seal = await capture.getSeal(asset.nid)
console.log(seal.status, seal.asset.sha256)
for (const commit of seal.commits) {
  console.log(commit.chainId, commit.tx, commit.status)
}
```

`ref` is a Nid or a SHA-256 (64 hex characters). The configured API must provide `/seals/{ref}/`.

- `status` and `commits` are what the service reports. The SDK does not read the blockchain, so do not present them as a verification result.
- Fields can be `null`, for example `assetTree` before signing or `tx` before sending. `redactedFields` lists what was withheld from you.
- `c2pa.present` is `null` when the service has not checked the file for C2PA data yet, as for a regular upload. This does not mean the file has no C2PA data, so compare with `=== false` instead of using `!seal.c2pa.present`.
- A `404` means the file is not registered or not visible to your token. Service failures and unusable responses raise `NetworkError`; they never return empty evidence.
- This does not replace `getHistory`. A commit here has no author, action or time: `block` is a block number, and `recorder` is the address that sent the transaction.

### `capture.getHistory(nid)`

Get commit history of an asset.

### `capture.getAssetTree(nid)`

Get merged provenance data.

## Error Handling

```typescript
import {
  CaptureError,
  AuthenticationError,
  NotFoundError,
  ValidationError,
} from '@numbersprotocol/capture-sdk'

try {
  await capture.get('invalid-nid')
} catch (error) {
  if (error instanceof NotFoundError) {
    console.log('Asset not found')
  } else if (error instanceof AuthenticationError) {
    console.log('Auth failed')
  } else if (error instanceof CaptureError) {
    console.log('Error:', error.code, error.message)
  }
}
```

## Requirements

- Node.js 22.23.4+ (22.x), 24.22.1+ (24.x), or 26.12.1+ (26.x); or a modern browser with Web Crypto API
- Development and publishing use Node.js 24.22.1 (see the repository's `.nvmrc`).

## License

MIT
