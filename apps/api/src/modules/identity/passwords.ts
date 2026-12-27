import { Injectable } from '@nestjs/common';
import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(argon2);

interface Cost {
  /** KiB. */
  readonly memory: number;
  readonly passes: number;
  readonly parallelism: number;
}

/**
 * OWASP's Password Storage Cheat Sheet, read on 2026-12-26. Raise it here: every hash carries
 * its cost and is made again at the next sign-in when that is lower.
 */
const COST: Cost = { memory: 19_456, passes: 2, parallelism: 1 };
const SALT_BYTES = 16;
const HASH_BYTES = 32;

const ENCODED =
  /^\$argon2id\$v=19\$m=(\d{1,8}),t=(\d{1,4}),p=(\d{1,3})\$([\w+/]{11,86})\$([\w+/]{22,86})$/;

const toText = (bytes: Buffer): string => bytes.toString('base64').replaceAll('=', '');

function parse(encoded: string) {
  const [, memory, passes, parallelism, salt, hash] = ENCODED.exec(encoded) ?? [];
  if (salt === undefined || hash === undefined) return undefined;
  return {
    cost: { memory: Number(memory), passes: Number(passes), parallelism: Number(parallelism) },
    salt: Buffer.from(salt, 'base64'),
    hash: Buffer.from(hash, 'base64'),
  };
}

function digest(password: string, salt: Buffer, length: number, cost: Cost): Promise<Buffer> {
  // One spelling of each character: the same password typed on another
  // keyboard can arrive as other code points.
  return derive('argon2id', {
    message: password.normalize('NFKC'),
    nonce: salt,
    tagLength: length,
    ...cost,
  });
}

@Injectable()
export class Passwords {
  private readonly nobody = this.hash(randomBytes(SALT_BYTES).toString('hex'));

  async hash(password: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const hash = await digest(password, salt, HASH_BYTES, COST);
    const { memory, passes, parallelism } = COST;
    return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${toText(salt)}$${toText(hash)}`;
  }

  /**
   * With no hash the answer is no, after the same work: the time a sign-in takes must not tell
   * whether the account exists.
   */
  async verify(password: string, encoded: string | undefined): Promise<boolean> {
    const parsed = parse(encoded ?? (await this.nobody));
    if (!parsed) throw new Error('A stored password hash is not in the form this version writes');
    const actual = await digest(password, parsed.salt, parsed.hash.length, parsed.cost);
    return timingSafeEqual(actual, parsed.hash) && encoded !== undefined;
  }

  isOutdated(encoded: string): boolean {
    const cost = parse(encoded)?.cost;
    return (
      cost?.memory !== COST.memory ||
      cost.passes !== COST.passes ||
      cost.parallelism !== COST.parallelism
    );
  }
}
