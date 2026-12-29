import { foundry, sepolia } from "wagmi/chains";
import { isAddress, type Address } from "viem";

/** The official v0.0.7 deployment on Sepolia. */
const SEPOLIA_IDENTITY_SYSTEM_ADDRESS =
  "0x8C1940e044B4e2f63E36B1c1312DdeE3Af9e5b8b" as const;

const SEPOLIA_PROFILE_SYSTEM_ADDRESS =
  "0xD09656B0E65dcf9Eb58d802c3A731Ae5008AE63F" as const;

/** Deterministic addresses from the first two deployments in `make deploy-anvil`. */
const ANVIL_IDENTITY_SYSTEM_ADDRESS =
  "0x5FbDB2315678afecb367f032d93F642f64180aa3" as const;

const ANVIL_PROFILE_SYSTEM_ADDRESS =
  "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512" as const;

/**
 * Resolve a configured address, falling back only when it is missing. An
 * invalid value throws, so a typo cannot silently target Sepolia.
 * Exported so the contract-address self-check can exercise it.
 */
export function deploymentAddress(
  value: string | undefined,
  fallback: Address,
  envName: string
): Address {
  const trimmed = value?.trim();
  if (!trimmed) return fallback;
  if (!isAddress(trimmed)) {
    throw new Error(`Invalid contract address for ${envName}: ${trimmed}`);
  }
  return trimmed;
}

export interface SystemAddresses {
  identity: Address;
  profile: Address;
}

/**
 * Contract addresses per chain. The env overrides target the local Foundry
 * chain, so `/claim` can stay on the official Sepolia deployment while the
 * rest of the app talks to Anvil in the same session.
 */
export const SYSTEM_ADDRESSES: Partial<Record<number, SystemAddresses>> = {
  [foundry.id]: {
    identity: deploymentAddress(
      process.env.NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS,
      ANVIL_IDENTITY_SYSTEM_ADDRESS,
      "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"
    ),
    profile: deploymentAddress(
      process.env.NEXT_PUBLIC_PROFILE_SYSTEM_ADDRESS,
      ANVIL_PROFILE_SYSTEM_ADDRESS,
      "NEXT_PUBLIC_PROFILE_SYSTEM_ADDRESS"
    ),
  },
  [sepolia.id]: {
    identity: SEPOLIA_IDENTITY_SYSTEM_ADDRESS,
    profile: SEPOLIA_PROFILE_SYSTEM_ADDRESS,
  },
};

/**
 * Resolve the system addresses for a chain that is both supported and present
 * in the wagmi config. Unsupported wallet chains must not fall back to another
 * configured client.
 */
export function resolveSystemAddresses(
  chainId: number | undefined,
  configuredChainIds: readonly number[]
): SystemAddresses | undefined {
  if (chainId === undefined) return undefined;
  if (!configuredChainIds.includes(chainId)) return undefined;
  return SYSTEM_ADDRESSES[chainId];
}

/**
 * Block IdentitySystem was deployed in, per chain; update it together with the
 * addresses. Notifications only scan the chains listed here.
 */
export const DEPLOY_BLOCKS: Partial<Record<number, bigint>> = {
  [foundry.id]: 0n,
  [sepolia.id]: 12_384_330n,
};

export * from "./types.responses";

// IdentitySystem ABI

export const IDENTITY_SYSTEM_ABI = [
  {
    type: "constructor",
    inputs: [
      {
        name: "_dev",
        type: "address",
        internalType: "address",
      },
      {
        name: "_devFeeReceiver",
        type: "address",
        internalType: "address",
      },
      {
        name: "_devFee",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "MAX_DEV_FEE",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "MIN_ROOT_AGE",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "acceptDev",
    inputs: [],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "acceptProfileTransfer",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "admin",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "approve",
    inputs: [
      {
        name: "to",
        type: "address",
        internalType: "address",
      },
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "attestToken",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "duration",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "balanceOf",
    inputs: [
      {
        name: "owner",
        type: "address",
        internalType: "address",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "burnToken",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "cancelProfileTransfer",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "createRootIdentity",
    inputs: [
      {
        name: "displayName",
        type: "string",
        internalType: "string",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "createToken",
    inputs: [
      {
        name: "tokenName",
        type: "string",
        internalType: "string",
      },
      {
        name: "tokenType",
        type: "string",
        internalType: "string",
      },
      {
        name: "tokenValue",
        type: "bytes",
        internalType: "bytes",
      },
      {
        name: "about",
        type: "string",
        internalType: "string",
      },
      {
        name: "validUntil",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "dev",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "devFee",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "devFeeReceiver",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "flagToken",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "formatTokenId",
    inputs: [
      {
        name: "id",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "string",
        internalType: "string",
      },
    ],
    stateMutability: "pure",
  },
  {
    type: "function",
    name: "getActiveAttestationCount",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getActiveAttestations",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "tuple[]",
        internalType: "struct DataTypes.Attestation[]",
        components: [
          {
            name: "attesterTokenId",
            type: "uint256",
            internalType: "uint256",
          },
          {
            name: "attesterAddress",
            type: "address",
            internalType: "address",
          },
          {
            name: "timestamp",
            type: "uint256",
            internalType: "uint256",
          },
          {
            name: "revokedAt",
            type: "uint256",
            internalType: "uint256",
          },
          {
            name: "expiresAt",
            type: "uint256",
            internalType: "uint256",
          },
        ],
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getApproved",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getAttestations",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "tuple[]",
        internalType: "struct DataTypes.Attestation[]",
        components: [
          {
            name: "attesterTokenId",
            type: "uint256",
            internalType: "uint256",
          },
          {
            name: "attesterAddress",
            type: "address",
            internalType: "address",
          },
          {
            name: "timestamp",
            type: "uint256",
            internalType: "uint256",
          },
          {
            name: "revokedAt",
            type: "uint256",
            internalType: "uint256",
          },
          {
            name: "expiresAt",
            type: "uint256",
            internalType: "uint256",
          },
        ],
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getAttestationsByAttester",
    inputs: [
      {
        name: "attesterRootId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "tokenIds",
        type: "uint256[]",
        internalType: "uint256[]",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getAttestationsPaged",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "offset",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "limit",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "page",
        type: "tuple[]",
        internalType: "struct DataTypes.Attestation[]",
        components: [
          {
            name: "attesterTokenId",
            type: "uint256",
            internalType: "uint256",
          },
          {
            name: "attesterAddress",
            type: "address",
            internalType: "address",
          },
          {
            name: "timestamp",
            type: "uint256",
            internalType: "uint256",
          },
          {
            name: "revokedAt",
            type: "uint256",
            internalType: "uint256",
          },
          {
            name: "expiresAt",
            type: "uint256",
            internalType: "uint256",
          },
        ],
      },
      {
        name: "total",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getAttestersDetailed",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "activeOnly",
        type: "bool",
        internalType: "bool",
      },
      {
        name: "offset",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "limit",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "page",
        type: "tuple[]",
        internalType: "struct DataTypes.AttesterView[]",
        components: [
          {
            name: "attestation",
            type: "tuple",
            internalType: "struct DataTypes.Attestation",
            components: [
              {
                name: "attesterTokenId",
                type: "uint256",
                internalType: "uint256",
              },
              {
                name: "attesterAddress",
                type: "address",
                internalType: "address",
              },
              {
                name: "timestamp",
                type: "uint256",
                internalType: "uint256",
              },
              {
                name: "revokedAt",
                type: "uint256",
                internalType: "uint256",
              },
              {
                name: "expiresAt",
                type: "uint256",
                internalType: "uint256",
              },
            ],
          },
          {
            name: "displayName",
            type: "string",
            internalType: "string",
          },
        ],
      },
      {
        name: "total",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getProfileTokenId",
    inputs: [
      {
        name: "wallet",
        type: "address",
        internalType: "address",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getRootIdentityView",
    inputs: [
      {
        name: "rootId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "tuple",
        internalType: "struct DataTypes.RootIdentityView",
        components: [
          {
            name: "tokenId",
            type: "uint256",
            internalType: "uint256",
          },
          {
            name: "walletAddress",
            type: "address",
            internalType: "address",
          },
          {
            name: "displayName",
            type: "string",
            internalType: "string",
          },
          {
            name: "createdAt",
            type: "uint256",
            internalType: "uint256",
          },
          {
            name: "isActive",
            type: "bool",
            internalType: "bool",
          },
          {
            name: "tokenCount",
            type: "uint256",
            internalType: "uint256",
          },
        ],
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getTokensForRoot",
    inputs: [
      {
        name: "rootId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256[]",
        internalType: "uint256[]",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getTransferHistory",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "address[]",
        internalType: "address[]",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getWalletTokens",
    inputs: [
      {
        name: "wallet",
        type: "address",
        internalType: "address",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256[]",
        internalType: "uint256[]",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "hasAttested",
    inputs: [
      {
        name: "attesterRootId",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "bool",
        internalType: "bool",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "hasProfile",
    inputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
    ],
    outputs: [
      {
        name: "",
        type: "bool",
        internalType: "bool",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "isApprovedForAll",
    inputs: [
      {
        name: "owner",
        type: "address",
        internalType: "address",
      },
      {
        name: "operator",
        type: "address",
        internalType: "address",
      },
    ],
    outputs: [
      {
        name: "",
        type: "bool",
        internalType: "bool",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "mintProfileToken",
    inputs: [
      {
        name: "to",
        type: "address",
        internalType: "address",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "minted",
    inputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "name",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "string",
        internalType: "string",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "ownerOf",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "ownerToRootId",
    inputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "pendingDev",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "pendingProfileTransfer",
    inputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "profileSystem",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "proposeDev",
    inputs: [
      {
        name: "newDev",
        type: "address",
        internalType: "address",
      },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "revokeAttestation",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "rootIdentities",
    inputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "walletAddress",
        type: "address",
        internalType: "address",
      },
      {
        name: "displayName",
        type: "string",
        internalType: "string",
      },
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "createdAt",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "isActive",
        type: "bool",
        internalType: "bool",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "rootToTokenIds",
    inputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "safeTransferFrom",
    inputs: [
      {
        name: "from",
        type: "address",
        internalType: "address",
      },
      {
        name: "to",
        type: "address",
        internalType: "address",
      },
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "safeTransferFrom",
    inputs: [
      {
        name: "from",
        type: "address",
        internalType: "address",
      },
      {
        name: "to",
        type: "address",
        internalType: "address",
      },
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "data",
        type: "bytes",
        internalType: "bytes",
      },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setApprovalForAll",
    inputs: [
      {
        name: "operator",
        type: "address",
        internalType: "address",
      },
      {
        name: "approved",
        type: "bool",
        internalType: "bool",
      },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setDevFee",
    inputs: [
      {
        name: "newDevFee",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setDevFeeReceiver",
    inputs: [
      {
        name: "receiver",
        type: "address",
        internalType: "address",
      },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setProfileSystem",
    inputs: [
      {
        name: "_profileSystem",
        type: "address",
        internalType: "address",
      },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "supportsInterface",
    inputs: [
      {
        name: "interfaceId",
        type: "bytes4",
        internalType: "bytes4",
      },
    ],
    outputs: [
      {
        name: "",
        type: "bool",
        internalType: "bool",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "symbol",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "string",
        internalType: "string",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "tokenTypeOf",
    inputs: [
      {
        name: "id",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint8",
        internalType: "enum DataTypes.TokenType",
      },
    ],
    stateMutability: "pure",
  },
  {
    type: "function",
    name: "tokenURI",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "string",
        internalType: "string",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "tokens",
    inputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "parentRootId",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "tokenName",
        type: "string",
        internalType: "string",
      },
      {
        name: "tokenType",
        type: "string",
        internalType: "string",
      },
      {
        name: "tokenValue",
        type: "bytes",
        internalType: "bytes",
      },
      {
        name: "about",
        type: "string",
        internalType: "string",
      },
      {
        name: "validUntil",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "createdAt",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "totalAttestationCount",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "revokedCount",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "isFlagged",
        type: "bool",
        internalType: "bool",
      },
      {
        name: "flagCount",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "transferCount",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "transferFrom",
    inputs: [
      {
        name: "from",
        type: "address",
        internalType: "address",
      },
      {
        name: "to",
        type: "address",
        internalType: "address",
      },
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "transferHistory",
    inputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "transferToken",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "sendingTo",
        type: "address",
        internalType: "address",
      },
    ],
    outputs: [],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "walletTokens",
    inputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "withdrawDevFees",
    inputs: [],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "event",
    name: "Approval",
    inputs: [
      {
        name: "owner",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "approved",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "tokenId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "ApprovalForAll",
    inputs: [
      {
        name: "owner",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "operator",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "approved",
        type: "bool",
        indexed: false,
        internalType: "bool",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "AttestationGiven",
    inputs: [
      {
        name: "attesterRootId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "tokenId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "expiresAt",
        type: "uint256",
        indexed: false,
        internalType: "uint256",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "AttestationRevoked",
    inputs: [
      {
        name: "attesterRootId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "tokenId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "attestationIndex",
        type: "uint256",
        indexed: false,
        internalType: "uint256",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "DevFeeReceiverSet",
    inputs: [
      {
        name: "receiver",
        type: "address",
        indexed: true,
        internalType: "address",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "DevFeeSet",
    inputs: [
      {
        name: "devFee",
        type: "uint256",
        indexed: false,
        internalType: "uint256",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "DevFeesWithdrawn",
    inputs: [
      {
        name: "receiver",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "amount",
        type: "uint256",
        indexed: false,
        internalType: "uint256",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "DevTransferProposed",
    inputs: [
      {
        name: "dev",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "pendingDev",
        type: "address",
        indexed: true,
        internalType: "address",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "DevTransferred",
    inputs: [
      {
        name: "previousDev",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "newDev",
        type: "address",
        indexed: true,
        internalType: "address",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "ProfileSystemSet",
    inputs: [
      {
        name: "profileSystem",
        type: "address",
        indexed: true,
        internalType: "address",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "ProfileTransferCancelled",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "from",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "to",
        type: "address",
        indexed: true,
        internalType: "address",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "ProfileTransferOffered",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "from",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "to",
        type: "address",
        indexed: true,
        internalType: "address",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "RootIdentityCreated",
    inputs: [
      {
        name: "rootId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "owner",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "username",
        type: "string",
        indexed: false,
        internalType: "string",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "TokenAutoFlagged",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "reason",
        type: "string",
        indexed: false,
        internalType: "string",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "TokenBurned",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "rootId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "TokenCreated",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "rootId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "tokenName",
        type: "string",
        indexed: false,
        internalType: "string",
      },
      {
        name: "tokenType",
        type: "string",
        indexed: false,
        internalType: "string",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "TokenFlagged",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "flagger",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "flagCount",
        type: "uint256",
        indexed: false,
        internalType: "uint256",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "TokenTransferred",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "from",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "to",
        type: "address",
        indexed: true,
        internalType: "address",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "Transfer",
    inputs: [
      {
        name: "from",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "to",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "tokenId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
    ],
    anonymous: false,
  },
  {
    type: "error",
    name: "AlreadyAttested",
    inputs: [],
  },
  {
    type: "error",
    name: "AlreadyFlaggedByRoot",
    inputs: [],
  },
  {
    type: "error",
    name: "AlreadyHasRoot",
    inputs: [],
  },
  {
    type: "error",
    name: "AlreadyRevoked",
    inputs: [],
  },
  {
    type: "error",
    name: "AttestationExpired",
    inputs: [],
  },
  {
    type: "error",
    name: "CannotAttestOwnToken",
    inputs: [],
  },
  {
    type: "error",
    name: "CannotFlagOwnToken",
    inputs: [],
  },
  {
    type: "error",
    name: "CannotTransferRoot",
    inputs: [],
  },
  {
    type: "error",
    name: "DevFeeTooHigh",
    inputs: [],
  },
  {
    type: "error",
    name: "DevFeeTransferFailed",
    inputs: [],
  },
  {
    type: "error",
    name: "ERC721IncorrectOwner",
    inputs: [
      {
        name: "sender",
        type: "address",
        internalType: "address",
      },
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "owner",
        type: "address",
        internalType: "address",
      },
    ],
  },
  {
    type: "error",
    name: "ERC721InsufficientApproval",
    inputs: [
      {
        name: "operator",
        type: "address",
        internalType: "address",
      },
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
  },
  {
    type: "error",
    name: "ERC721InvalidApprover",
    inputs: [
      {
        name: "approver",
        type: "address",
        internalType: "address",
      },
    ],
  },
  {
    type: "error",
    name: "ERC721InvalidOperator",
    inputs: [
      {
        name: "operator",
        type: "address",
        internalType: "address",
      },
    ],
  },
  {
    type: "error",
    name: "ERC721InvalidOwner",
    inputs: [
      {
        name: "owner",
        type: "address",
        internalType: "address",
      },
    ],
  },
  {
    type: "error",
    name: "ERC721InvalidReceiver",
    inputs: [
      {
        name: "receiver",
        type: "address",
        internalType: "address",
      },
    ],
  },
  {
    type: "error",
    name: "ERC721InvalidSender",
    inputs: [
      {
        name: "sender",
        type: "address",
        internalType: "address",
      },
    ],
  },
  {
    type: "error",
    name: "ERC721NonexistentToken",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
  },
  {
    type: "error",
    name: "IdSpaceExhausted",
    inputs: [],
  },
  {
    type: "error",
    name: "InvalidExpiry",
    inputs: [],
  },
  {
    type: "error",
    name: "InvalidTokenId",
    inputs: [],
  },
  {
    type: "error",
    name: "NoActiveAttestation",
    inputs: [],
  },
  {
    type: "error",
    name: "NoPendingProfileTransfer",
    inputs: [],
  },
  {
    type: "error",
    name: "NoRootIdentity",
    inputs: [],
  },
  {
    type: "error",
    name: "NotAdmin",
    inputs: [],
  },
  {
    type: "error",
    name: "NotDev",
    inputs: [],
  },
  {
    type: "error",
    name: "NotHolder",
    inputs: [],
  },
  {
    type: "error",
    name: "NotPendingDev",
    inputs: [],
  },
  {
    type: "error",
    name: "NotPendingProfileRecipient",
    inputs: [],
  },
  {
    type: "error",
    name: "NotToken",
    inputs: [],
  },
  {
    type: "error",
    name: "NotYourAttestation",
    inputs: [],
  },
  {
    type: "error",
    name: "OnlyProfileSystem",
    inputs: [],
  },
  {
    type: "error",
    name: "ProfileSystemAlreadySet",
    inputs: [],
  },
  {
    type: "error",
    name: "RecipientAlreadyHasProfile",
    inputs: [],
  },
  {
    type: "error",
    name: "RecipientHasNoRoot",
    inputs: [],
  },
  {
    type: "error",
    name: "RootDeactivated",
    inputs: [],
  },
  {
    type: "error",
    name: "RootNonTransferable",
    inputs: [],
  },
  {
    type: "error",
    name: "RootTooNew",
    inputs: [],
  },
  {
    type: "error",
    name: "SelfTransfer",
    inputs: [],
  },
  {
    type: "error",
    name: "TokenExpired",
    inputs: [],
  },
  {
    type: "error",
    name: "UseTransferToken",
    inputs: [],
  },
  {
    type: "error",
    name: "ZeroAddress",
    inputs: [],
  },
] as const;

// ProfileSystem ABI

export const PROFILE_SYSTEM_ABI = [
  {
    type: "constructor",
    inputs: [
      {
        name: "_identitySystem",
        type: "address",
        internalType: "address",
      },
    ],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "cleanupBurnedProfile",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "createProfile",
    inputs: [
      {
        name: "data",
        type: "tuple",
        internalType: "struct DataTypes.ProfileMetadata",
        components: [
          {
            name: "name",
            type: "string",
            internalType: "string",
          },
          {
            name: "username",
            type: "string",
            internalType: "string",
          },
          {
            name: "nationality",
            type: "string",
            internalType: "string",
          },
          {
            name: "github",
            type: "string",
            internalType: "string",
          },
          {
            name: "email",
            type: "string",
            internalType: "string",
          },
          {
            name: "discord",
            type: "string",
            internalType: "string",
          },
          {
            name: "xDotCom",
            type: "string",
            internalType: "string",
          },
          {
            name: "websitePortfolioLink",
            type: "string",
            internalType: "string",
          },
          {
            name: "ens",
            type: "string",
            internalType: "string",
          },
          {
            name: "avatarId",
            type: "string",
            internalType: "string",
          },
        ],
      },
      {
        name: "links",
        type: "tuple[]",
        internalType: "struct DataTypes.LinkUpdate[]",
        components: [
          {
            name: "index",
            type: "uint32",
            internalType: "uint32",
          },
          {
            name: "label",
            type: "string",
            internalType: "string",
          },
          {
            name: "url",
            type: "string",
            internalType: "string",
          },
        ],
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "getLinks",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "offset",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "limit",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "page",
        type: "tuple[]",
        internalType: "struct DataTypes.ProfileLink[]",
        components: [
          {
            name: "label",
            type: "string",
            internalType: "string",
          },
          {
            name: "url",
            type: "string",
            internalType: "string",
          },
        ],
      },
      {
        name: "total",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getProfile",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "tuple",
        internalType: "struct DataTypes.ProfileMetadata",
        components: [
          {
            name: "name",
            type: "string",
            internalType: "string",
          },
          {
            name: "username",
            type: "string",
            internalType: "string",
          },
          {
            name: "nationality",
            type: "string",
            internalType: "string",
          },
          {
            name: "github",
            type: "string",
            internalType: "string",
          },
          {
            name: "email",
            type: "string",
            internalType: "string",
          },
          {
            name: "discord",
            type: "string",
            internalType: "string",
          },
          {
            name: "xDotCom",
            type: "string",
            internalType: "string",
          },
          {
            name: "websitePortfolioLink",
            type: "string",
            internalType: "string",
          },
          {
            name: "ens",
            type: "string",
            internalType: "string",
          },
          {
            name: "avatarId",
            type: "string",
            internalType: "string",
          },
        ],
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "hasMintedProfile",
    inputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
    ],
    outputs: [
      {
        name: "",
        type: "bool",
        internalType: "bool",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "identitySystem",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "address",
        internalType: "contract IIdentitySystem",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "profiles",
    inputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "name",
        type: "string",
        internalType: "string",
      },
      {
        name: "username",
        type: "string",
        internalType: "string",
      },
      {
        name: "nationality",
        type: "string",
        internalType: "string",
      },
      {
        name: "github",
        type: "string",
        internalType: "string",
      },
      {
        name: "email",
        type: "string",
        internalType: "string",
      },
      {
        name: "discord",
        type: "string",
        internalType: "string",
      },
      {
        name: "xDotCom",
        type: "string",
        internalType: "string",
      },
      {
        name: "websitePortfolioLink",
        type: "string",
        internalType: "string",
      },
      {
        name: "ens",
        type: "string",
        internalType: "string",
      },
      {
        name: "avatarId",
        type: "string",
        internalType: "string",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "sweepDevFees",
    inputs: [
      {
        name: "to",
        type: "address",
        internalType: "address",
      },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "updateProfile",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "fields",
        type: "tuple[]",
        internalType: "struct DataTypes.FieldUpdate[]",
        components: [
          {
            name: "field",
            type: "uint8",
            internalType: "enum DataTypes.ProfileField",
          },
          {
            name: "value",
            type: "string",
            internalType: "string",
          },
        ],
      },
      {
        name: "links",
        type: "tuple[]",
        internalType: "struct DataTypes.LinkUpdate[]",
        components: [
          {
            name: "index",
            type: "uint32",
            internalType: "uint32",
          },
          {
            name: "label",
            type: "string",
            internalType: "string",
          },
          {
            name: "url",
            type: "string",
            internalType: "string",
          },
        ],
      },
    ],
    outputs: [],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "usernameTaken",
    inputs: [
      {
        name: "",
        type: "string",
        internalType: "string",
      },
    ],
    outputs: [
      {
        name: "",
        type: "bool",
        internalType: "bool",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "usernameToProfileTokenId",
    inputs: [
      {
        name: "",
        type: "string",
        internalType: "string",
      },
    ],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "event",
    name: "ProfileCreated",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
      {
        name: "owner",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "username",
        type: "string",
        indexed: false,
        internalType: "string",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "ProfileUpdated",
    inputs: [
      {
        name: "tokenId",
        type: "uint256",
        indexed: true,
        internalType: "uint256",
      },
    ],
    anonymous: false,
  },
  {
    type: "error",
    name: "AlreadyMintedProfile",
    inputs: [],
  },
  {
    type: "error",
    name: "DevFeeTransferFailed",
    inputs: [],
  },
  {
    type: "error",
    name: "InvalidLinkIndex",
    inputs: [],
  },
  {
    type: "error",
    name: "InvalidProfileUsernameChar",
    inputs: [],
  },
  {
    type: "error",
    name: "NotProfileOwner",
    inputs: [],
  },
  {
    type: "error",
    name: "OnlyIdentitySystem",
    inputs: [],
  },
  {
    type: "error",
    name: "ProfileNameRequired",
    inputs: [],
  },
  {
    type: "error",
    name: "ProfileNotFound",
    inputs: [],
  },
  {
    type: "error",
    name: "ProfileUsernameTaken",
    inputs: [],
  },
  {
    type: "error",
    name: "ProfileUsernameTooLong",
    inputs: [],
  },
  {
    type: "error",
    name: "ProfileUsernameTooShort",
    inputs: [],
  },
] as const;
