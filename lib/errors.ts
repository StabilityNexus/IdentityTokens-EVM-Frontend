import { decodeErrorResult, toFunctionSelector, type Hex } from "viem";
import { IDENTITY_SYSTEM_ABI, PROFILE_SYSTEM_ABI } from "./contracts";

const CONTRACT_ERRORS_ABI = [...IDENTITY_SYSTEM_ABI, ...PROFILE_SYSTEM_ABI];

/** Every contract error by selector: for a payload that carries only the selector, and to tell ours from viem's built-in Error and Panic. */
const ERROR_NAMES = new Map<string, string>(
  CONTRACT_ERRORS_ABI.flatMap((item) =>
    item.type === "error"
      ? [
          [
            toFunctionSelector(
              `${item.name}(${item.inputs.map((input) => input.type).join(",")})`
            ),
            item.name,
          ] as const,
        ]
      : []
  )
);

interface DecodedRevert {
  errorName: string;
  args?: readonly unknown[];
}

/**
 * The error a raw revert payload encodes: one of ours, or viem's built-in
 * Error(string) or Panic (`isContractError` tells them apart), with its
 * arguments. Anvil writes an error's arguments after the selector ("custom
 * error 0x…: …"), so a bare selector is matched too, without arguments.
 */
function decodeRevert(data: Hex): DecodedRevert | undefined {
  try {
    const { errorName, args } = decodeErrorResult({
      abi: CONTRACT_ERRORS_ABI,
      data,
    });
    return { errorName, args };
  } catch {
    const errorName = ERROR_NAMES.get(data.slice(0, 10).toLowerCase());
    return errorName ? { errorName } : undefined;
  }
}

/** viem's wording for each Solidity panic code (its panicReasons isn't exported). */
const PANIC_REASONS: Record<number, string> = {
  1: "An `assert` condition failed.",
  17: "Arithmetic operation resulted in underflow or overflow.",
  18: "Division or modulo by zero (e.g. `5 / 0` or `23 % 0`).",
  33: "Attempted to convert to an invalid type.",
  34: "Attempted to access a storage byte array that is incorrectly encoded.",
  49: "Performed `.pop()` on an empty array",
  50: "Array index is out of bounds.",
  65: "Allocated too much memory or created an array which is too large.",
  81: "Attempted to call a zero-initialized variable of internal function type.",
};

/** The reason a built-in Error(string) or Panic revert carries, if it is one. */
function builtinReason(revert: DecodedRevert | undefined): string | undefined {
  const arg = revert?.args?.[0];
  // "execution reverted" says nothing more than the message around it
  if (
    revert?.errorName === "Error" &&
    typeof arg === "string" &&
    arg &&
    arg.toLowerCase() !== "execution reverted"
  ) {
    return arg;
  }
  if (revert?.errorName === "Panic" && typeof arg === "bigint") {
    return PANIC_REASONS[Number(arg)] ?? `Panic code 0x${arg.toString(16)}.`;
  }
  return undefined;
}

const REVERT_DATA = /^0x[0-9a-fA-F]{8,}$/;

const CONTRACT_ERROR_NAMES = new Set(ERROR_NAMES.values());
const isContractError = (name: string) => CONTRACT_ERROR_NAMES.has(name);

/** The error and its causes, at most 10 deep, so a self-referencing chain can't loop. */
function causeChain(error: unknown): Record<string, unknown>[] {
  const chain: Record<string, unknown>[] = [];
  let node: unknown = error;
  for (let depth = 0; node && depth < 10; depth += 1) {
    const current = node as Record<string, unknown>;
    chain.push(current);
    node = current.cause;
  }
  return chain;
}

/**
 * The error a raw revert payload encodes (ours, or viem's built-in
 * Error(string) or Panic, with its arguments), from the raw revert data on
 * the error or its causes. A reverted receipt is replayed with
 * no ABI: geth-style nodes return that data in the RPC error's `data`, and
 * Anvil also writes it into the message ("custom error 0x0c296c8a").
 */
function rawRevert(error: unknown, text: string): DecodedRevert | undefined {
  for (const current of causeChain(error)) {
    const data = current.data;
    if (typeof data === "string" && REVERT_DATA.test(data)) {
      const decoded = decodeRevert(data as Hex);
      if (decoded) return decoded;
    }
  }
  const fromText = /custom error (0x[0-9a-fA-F]{8,})/.exec(text)?.[1];
  return fromText ? decodeRevert(fromText as Hex) : undefined;
}

const CONTRACT_ERROR_MESSAGES: Record<string, string> = {
  // Transfer
  RootNonTransferable: "Your identity can't be transferred to another wallet.",
  UseTransferToken:
    "Please use the Transfer function instead of direct transfer.",
  CannotTransferRoot: "Your identity can't be transferred to another wallet.",
  SelfTransfer: "You cannot transfer a token to yourself.",
  ZeroAddress: "Invalid address: cannot send to zero address.",
  NotHolder: "You do not own this token.",
  ERC721NonexistentToken: "This token doesn't exist; it may have been burned.",

  // Identity
  NoRootIdentity: "You need an identity first.",
  AlreadyHasRoot: "You already have an identity.",
  RootDeactivated: "Your identity has been deactivated.",
  InvalidExpiry: "The expiry date must be in the future.",

  // Profile
  AlreadyMintedProfile: "You already have a profile.",
  RecipientAlreadyHasProfile:
    "The receiving wallet already has a profile. It has to move that profile to another wallet or burn it first.",
  NoPendingProfileTransfer:
    "This profile transfer is no longer open. It was accepted or cancelled, or the profile was burned.",
  NotPendingProfileRecipient:
    "This profile transfer is for a different wallet.",
  ProfileNameRequired: "Profile name is required.",
  ProfileUsernameRequired: "Username is required.",
  ProfileUsernameTaken: "This username is already taken.",
  ProfileUsernameTooShort: "Username must be at least 3 characters.",
  ProfileUsernameTooLong: "Username must be 32 characters or fewer.",
  InvalidProfileUsernameChar:
    "Username can only contain lowercase letters, numbers, dots (.) and underscores (_).",
  NotProfileOwner: "Only the owner of this profile can edit it.",
  ProfileNotFound: "This profile does not exist or has been burned.",
  InvalidLinkIndex:
    "Your links changed since this page loaded. Reload and try again.",

  // Token
  NotToken: "This is not a valid token for this operation.",
  TokenExpired: "This token has expired.",
  InvalidTokenId: "That is not a valid token id.",
  IdSpaceExhausted: "No more ids are left for this token type.",

  // Attestation
  CannotAttestOwnToken: "You cannot attest your own token.",
  AlreadyAttested: "You have already attested this token.",
  NotYourAttestation: "This is not your attestation.",
  AlreadyRevoked: "This attestation has already been revoked.",
  AttestationExpired: "This attestation has expired.",
  TokenExpiresTooSoon:
    "The token expires too soon for this attestation duration.",
  NoActiveAttestation: "No active attestation found.",

  // Flag
  AlreadyFlaggedByRoot: "You have already flagged this token.",
  CannotFlagOwnToken: "You cannot flag your own token.",
  RootTooNew: "Your identity must be at least 30 days old to flag tokens.",

  // Admin
  NotAdmin: "Only the admin can perform this action.",
  OnlyProfileSystem: "This function can only be called by the Profile System.",
  ProfileSystemAlreadySet: "The Profile System has already been configured.",

  // Dev fee
  NotDev: "Only the dev wallet can do this.",
  NotPendingDev: "This wallet has not been proposed as the new dev.",
  DevFeeTooHigh: "The donation can be at most 5000% of the network fee.",
  DevFeeTransferFailed: "The donation receiver did not accept the transfer.",
};

/**
 * The human-readable text of an error and its `cause` chain.
 *
 * Deliberately narrow. Serialising the whole error pulls in viem's `abi`, which
 * declares every error name the contract has, so matching against it selects a
 * message unrelated to what actually reverted.
 */
function collectErrorText(error: unknown): string {
  const parts: string[] = [];

  for (const current of causeChain(error)) {
    for (const key of [
      "shortMessage",
      "details",
      "message",
      "errorName",
      "name",
    ]) {
      const value = current[key];
      if (typeof value === "string") parts.push(value);
    }

    if (Array.isArray(current.metaMessages)) {
      for (const line of current.metaMessages) {
        if (typeof line === "string") parts.push(line);
      }
    }

    const data = current.data as Record<string, unknown> | undefined;
    if (typeof data?.errorName === "string") parts.push(data.errorName);
  }

  return parts.join("\n");
}

export function getContractErrorMessage(error: unknown): string {
  if (!error) return "An unknown error occurred.";

  const errObj = error as Record<string, unknown>;

  // One of our contract errors without a message of its own, named as a last resort
  let decodedName: string | undefined;
  // An Error(string) or Panic reason viem already decoded
  let treeReason: string | undefined;
  // Walk viem's error tree for a ContractFunctionRevertedError or custom errorName
  if (typeof errObj?.walk === "function") {
    let customMsg: string | undefined;
    (errObj.walk as (cb: (node: Record<string, unknown>) => boolean) => void)(
      (node: Record<string, unknown>) => {
        const data = node?.data as Record<string, unknown> | undefined;
        const errorName = data?.errorName || node?.errorName || node?.name;
        if (
          typeof errorName === "string" &&
          CONTRACT_ERROR_MESSAGES[errorName]
        ) {
          customMsg = CONTRACT_ERROR_MESSAGES[errorName];
          return true;
        }
        if (typeof errorName === "string" && isContractError(errorName)) {
          decodedName = errorName;
        }
        treeReason ??= builtinReason(
          typeof errorName === "string"
            ? {
                errorName,
                args: data?.args as readonly unknown[] | undefined,
              }
            : undefined
        );
        return false;
      }
    );
    if (customMsg) return customMsg;
  }

  // Fall back to the error's own text. Every key here is a plain identifier, so
  // the word boundaries keep one error name from matching inside a longer one.
  const errorText =
    typeof error === "string" ? error : collectErrorText(errObj);

  const raw = rawRevert(error, errorText);
  const rawName = raw?.errorName;
  if (rawName && CONTRACT_ERROR_MESSAGES[rawName]) {
    return CONTRACT_ERROR_MESSAGES[rawName];
  }
  // Error(string) and Panic: their reason, even when viem's own text is generic
  const reason = builtinReason(raw) ?? treeReason;
  if (reason) {
    return `Execution reverted with reason: ${reason}${/[.!?]$/.test(reason) ? "" : "."}`;
  }
  // An Error(string) or Panic with no reason to show keeps viem's text below,
  // never its name.
  if (rawName && isContractError(rawName)) decodedName = rawName;

  for (const [errorName, message] of Object.entries(CONTRACT_ERROR_MESSAGES)) {
    if (new RegExp(`\\b${errorName}\\b`).test(errorText)) {
      return message;
    }
  }

  if (decodedName) {
    return `The contract rejected this transaction (${decodedName}).`;
  }

  // Fallback to shortMessage if useful
  if (typeof errObj?.shortMessage === "string") {
    return errObj.shortMessage;
  }

  if (typeof errObj?.message === "string") {
    return errObj.message.length > 200
      ? errObj.message.slice(0, 200) + "…"
      : errObj.message;
  }

  return "An unexpected error occurred. Please try again.";
}

// Sepolia Etherscan base URL
export const ETHERSCAN_BASE_URL = "https://sepolia.etherscan.io";

// Returns an Etherscan link for a transaction hash
export function getEtherscanTxUrl(txHash: string): string {
  return `${ETHERSCAN_BASE_URL}/tx/${txHash}`;
}

// Returns an Etherscan link for an address
export function getEtherscanAddressUrl(address: string): string {
  return `${ETHERSCAN_BASE_URL}/address/${address}`;
}
