import path from "node:path";
import { fileURLToPath } from "node:url";

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(THIS_DIR, "..", "..");
export const FIXTURE_RELATIVE_PATH = "/tests/fixtures/core-kitchen-sink.html";

export const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
};

export function resolveContainedPath(
  rootDir: string,
  requestPathname: string
): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(requestPathname);
  } catch {
    return null;
  }

  if (decoded.includes("\0")) {
    return null;
  }

  const segments = decoded.split(/[/\\]/);
  if (segments.some((segment) => segment === "..")) {
    return null;
  }

  const normalizedRoot = path.resolve(rootDir);
  const relative = decoded.replace(/^[/\\]+/, "");
  const resolved = path.resolve(normalizedRoot, relative);

  if (
    resolved !== normalizedRoot &&
    !resolved.startsWith(normalizedRoot + path.sep)
  ) {
    return null;
  }

  return resolved;
}
