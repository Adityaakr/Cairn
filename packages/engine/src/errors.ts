import type { RejectionCode } from "@cairn/format";

/** A reason to turn a record down. The engine catches it and returns it as the verdict. */
export class Rejected extends Error {
  constructor(
    readonly code: RejectionCode,
    message: string,
    readonly details: string[] = [],
  ) {
    super(message);
    this.name = "Rejected";
  }
}

/** Something wrong with the input or this machine, which says nothing about the record itself. */
export class EngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EngineError";
  }
}
