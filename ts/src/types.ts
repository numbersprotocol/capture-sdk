/**
 * Flexible file input type - SDK handles all conversions internally.
 */
export type FileInput =
  | string // File path (Node.js only)
  | File // Browser File object
  | Blob // Browser Blob
  | Buffer // Node.js Buffer
  | Uint8Array // Universal binary data

/**
 * Configuration options for the Capture client.
 */
export interface CaptureOptions {
  /** Authentication token for API access */
  token: string
  /** Use testnet environment (default: false) */
  testnet?: boolean
  /** Custom base URL (overrides testnet setting) */
  baseUrl?: string
}

/**
 * Options for signing asset registration.
 */
export interface SignOptions {
  /** Ethereum private key for EIP-191 signing */
  privateKey: string
}

/**
 * Options for registering a new asset.
 */
export interface RegisterOptions {
  /** Filename (required for Buffer/Uint8Array/Blob inputs) */
  filename?: string
  /** Brief description of the asset */
  caption?: string
  /** Asset title (max 25 characters) */
  headline?: string
  /** Pin to public IPFS gateway (default: true) */
  publicAccess?: boolean
  /** Optional signing configuration */
  sign?: SignOptions
}

/**
 * Options for updating an existing asset.
 */
export interface UpdateOptions {
  /** Updated description */
  caption?: string
  /** Updated title (max 25 characters) */
  headline?: string
  /** Description of the changes */
  commitMessage?: string
  /** Custom metadata fields */
  customMetadata?: Record<string, unknown>
}

/**
 * Registered asset information.
 */
export interface Asset {
  /** Numbers ID (NID) - unique identifier */
  nid: string
  /** Original filename */
  filename: string
  /** MIME type of the asset */
  mimeType: string
  /** Asset description */
  caption?: string
  /** Asset title */
  headline?: string
}

/**
 * A single commit in the asset's history.
 */
export interface Commit {
  /** CID of the asset tree at this commit */
  assetTreeCid: string
  /** Blockchain transaction hash */
  txHash: string
  /** Original creator's address */
  author: string
  /** Address that made this commit */
  committer: string
  /** Unix timestamp of the commit */
  timestamp: number
  /** Description of the action */
  action: string
}

/**
 * License information for an asset.
 */
export interface License {
  /** License name (e.g., "CC BY 4.0") */
  name?: string
  /** URL to the license document */
  document?: string
}

/**
 * Merged asset tree containing full provenance data.
 * Follows the Numbers Protocol AssetTree specification.
 * @see https://docs.numbersprotocol.io/introduction/numbers-protocol/defining-web3-assets/assettree
 */
export interface AssetTree {
  /** Asset content identifier (IPFS CID) */
  assetCid?: string
  /** SHA-256 hash of the asset file */
  assetSha256?: string
  /** Creator's name */
  creatorName?: string
  /** Creator's wallet address */
  creatorWallet?: string
  /** Unix timestamp when asset was created */
  createdAt?: number
  /** Location where asset was created */
  locationCreated?: string
  /** Asset description/abstract */
  caption?: string
  /** Asset title */
  headline?: string
  /** License information */
  license?: License
  /** MIME type (encodingFormat) */
  mimeType?: string
  /** NFT record CID (if asset has been minted as NFT) */
  nftRecord?: string
  /** URL of website that uses the asset */
  usedBy?: string
  /** IPFS CID of the integrity proof */
  integrityCid?: string
  /** Digital source type (e.g., digitalCapture, trainedAlgorithmicMedia) */
  digitalSourceType?: string
  /** Mining/indexing preference */
  miningPreference?: string
  /** AI/algorithm information for generated content */
  generatedBy?: string
  /** Additional fields from commits */
  [key: string]: unknown
}

/**
 * Integrity proof for asset registration.
 * @internal
 */
export interface IntegrityProof {
  proof_hash: string
  asset_mime_type: string
  created_at: number
}

/**
 * Signature data for asset registration.
 * @internal
 */
export interface AssetSignature {
  proofHash: string
  provider: string
  signature: string
  publicKey: string
  integritySha: string
}

/**
 * API response for asset registration/retrieval.
 * @internal
 */
export interface AssetApiResponse {
  id: string
  asset_file_name: string
  asset_file_mime_type: string
  caption?: string
  headline?: string
}

/**
 * API response for commit history.
 * @internal
 */
export interface CommitApiResponse {
  assetTreeCid: string
  txHash: string
  author: string
  committer: string
  timestampCreated: number
  action: string
}

/**
 * API response for asset history endpoint.
 * @internal
 */
export interface HistoryApiResponse {
  nid: string
  commits: CommitApiResponse[]
}

/**
 * Options for searching similar assets.
 */
export interface AssetSearchOptions {
  /** URL of the file to search */
  fileUrl?: string
  /** File to search (path, File, Blob, Buffer, or Uint8Array) */
  file?: FileInput
  /** Numbers ID of an existing asset to search */
  nid?: string
  /** Similarity threshold (0-1, lower means more similar) */
  threshold?: number
  /** Number of results to return */
  sampleCount?: number
}

/**
 * A similar asset match from the search results.
 */
export interface SimilarMatch {
  /** Numbers ID of the matched asset */
  nid: string
  /** Distance score (lower means more similar) */
  distance: number
}

/**
 * Result of an asset search operation.
 */
export interface AssetSearchResult {
  /** NID of the exact match (empty if none) */
  preciseMatch: string
  /** MIME type of the input file */
  inputFileMimeType: string
  /** List of similar asset matches */
  similarMatches: SimilarMatch[]
  /** Order ID for the search transaction */
  orderId: string
}

/**
 * An NFT record from the NFT search results.
 */
export interface NftRecord {
  /** NFT token ID */
  tokenId: string
  /** Smart contract address */
  contract: string
  /** Blockchain network (e.g., 'ethereum', 'polygon') */
  network: string
  /** Owner's wallet address */
  owner?: string
}

/**
 * Result of an NFT search operation.
 */
export interface NftSearchResult {
  /** List of NFT records found */
  records: NftRecord[]
  /** Order ID for the search transaction */
  orderId: string
}

/** Which registered file the reference matched. */
export interface SealMatch {
  /** Normalized input: `nid:<nid>` or `sha256:<hex>` */
  input: string
  /** Matched file, e.g. `original`, `signed` or `legacy_child` */
  role: string
}

/** The sealed file. */
export interface SealAsset {
  nid: string
  sha256: string
  mime: string
  /** Link to the exact sealed file; null when it is withheld (see `redactedFields`) */
  url: string | null
  public: boolean
}

/** The signed asset tree. */
export interface SealAssetTree {
  cid: string
  sha256: string
  /** Asset tree exactly as signed. Kept as text because re-serializing it would change its hash. */
  json: string
  signature: string
}

/** C2PA information of the sealed file. */
export interface SealC2pa {
  /**
   * Whether the file contains C2PA data. Null means the service has not checked the file yet,
   * as for a regular upload. It does not mean "no C2PA", so do not treat it as false.
   */
  present: boolean | null
  certSha256: string | null
}

/** State of the signature supplied by the uploader. */
export interface SealSourceSignature {
  status: string
}

/** One on-chain record. Fields are null until, or unless, the service knows them. */
export interface SealCommit {
  chainId: number | null
  contract: string | null
  tx: string | null
  /** Block number. This is not a timestamp. */
  block: number | null
  /** Address that sent the transaction. This is not the author of the asset. */
  recorder: string | null
  /** e.g. `pending`, `confirmed`, `failed`, `withdrawn` or `unchecked` */
  status: string
}

/**
 * Seal evidence as reported by the service.
 *
 * This is evidence to be checked, not a verification result: the SDK does not
 * read the blockchain or validate any signature.
 */
export interface SealEvidence {
  /** e.g. `pending`, `sealed`, `failed`, `withdrawn` or `legacy` */
  status: string
  match: SealMatch
  asset: SealAsset
  /** Null when no signed asset tree exists (not signed yet, or a legacy asset) */
  assetTree: SealAssetTree | null
  c2pa: SealC2pa
  sourceSignature: SealSourceSignature
  /** One entry per chain or legacy record; may be empty */
  commits: SealCommit[]
  /** True when the asset only has records from the previous system */
  legacy: boolean
  /** Names of fields the service withheld from the current user */
  redactedFields: string[]
}
