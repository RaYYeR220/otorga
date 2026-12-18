/** Contract error codes of the Otorga account (100–124), referee (200–206) and factory (300). */
export const ERROR_NAMES: Record<number, string> = {
  100: "NotBound",
  101: "TermsMismatch",
  102: "BadMilestone",
  103: "NotSubmitted",
  104: "AlreadySubmitted",
  105: "WindowOpen",
  106: "Disputed",
  107: "DeadlinePassed",
  108: "DeadlineNotReached",
  109: "NoDeadline",
  110: "Closed",
  111: "NotParty",
  112: "BadContext",
  113: "NotEscrow",
  114: "FnNotAllowed",
  115: "BadArgs",
  116: "NotSelf",
  117: "BadFeeAddress",
  118: "LocalViaFire",
  119: "NoPrice",
  120: "StalePrice",
  121: "BadPrice",
  122: "BadTerms",
  123: "NotTrustlessWork",
  124: "NothingToClaim",
  200: "BadMilestone",
  201: "NotDisputed",
  202: "Closed",
  203: "BadSplit",
  204: "DeadlineRefund",
  205: "NotFinished",
  206: "NothingToSweep",
  300: "NotTrustlessWork",
};

export class OtorgaError extends Error {
  /** Contract error code when the failure came from a contract, e.g. 105. */
  readonly code?: number;
  /** Otorga error name for codes 100–203 (`WindowOpen`, `Disputed`…). */
  readonly reason?: string;
  readonly hash?: string;

  constructor(message: string, opts: { code?: number; hash?: string } = {}) {
    super(message);
    this.name = "OtorgaError";
    this.code = opts.code;
    this.reason = opts.code !== undefined ? ERROR_NAMES[opts.code] : undefined;
    this.hash = opts.hash;
  }
}

/**
 * The most specific contract error in a host diagnostic: the account's own `__check_auth` error
 * when authentication failed, otherwise the first `Error(Contract, #N)` (text) or
 * `{"contract":N}` (simulation events, e.g. a constructor refusing inside `create_deal`).
 */
export function contractErrorCode(text: string): number | undefined {
  const auth = text.match(/failed account authentication with error.{0,240}?(?:Error\(Contract, #|"contract":)(\d+)/s);
  if (auth) return Number(auth[1]);
  const any = text.match(/Error\(Contract, #(\d+)\)/) ?? text.match(/"error":\{"contract":(\d+)\}/);
  return any ? Number(any[1]) : undefined;
}

export function fromSimulation(error: string, what: string): OtorgaError {
  const code = contractErrorCode(error);
  const name = code !== undefined ? ERROR_NAMES[code] ?? `#${code}` : undefined;
  return new OtorgaError(`${what} refused${name ? `: ${name}` : ""}`, { code });
}
