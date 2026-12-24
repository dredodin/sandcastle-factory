import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";

const OPTIONS = { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 } as const;

// Runs a command in `cwd` and returns its trimmed stdout; a non-zero exit throws.
export const sh = (cwd: string, command: string, ...args: readonly string[]): string =>
  execFileSync(command, args, { ...OPTIONS, cwd }).trim();

// Like `sh`, with `env` over the process environment.
export const shEnv = (cwd: string, env: Readonly<Record<string, string>>, command: string, ...args: readonly string[]): string =>
  execFileSync(command, args, { ...OPTIONS, cwd, env: { ...process.env, ...env } }).trim();

// Like `sh`, feeding `input` to the command's stdin.
export const shIn = (cwd: string, input: string, command: string, ...args: readonly string[]): string =>
  execFileSync(command, args, { ...OPTIONS, cwd, input }).trim();

// Like `sh`, without blocking the event loop; a failure's error carries `code`, `stdout` and `stderr`.
export const shAsync = async (cwd: string, command: string, ...args: readonly string[]): Promise<string> =>
  (await promisify(execFile)(command, args, { ...OPTIONS, cwd })).stdout.trim();

export const succeeds = (cwd: string, command: string, ...args: readonly string[]): boolean => {
  try {
    sh(cwd, command, ...args);
    return true;
  } catch {
    return false;
  }
};
