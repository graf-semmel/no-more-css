import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  readMacOsKeychainPassword,
  resolveFactoryGitHubTokenWithKeychain,
  resolveOptionalFactoryGitHubTokenWithKeychain,
} from "./github.ts";
import type { GitHubTokenKeychainConfig } from "./github.ts";

const SAMPLE_KEYCHAIN: GitHubTokenKeychainConfig = {
  service: "no-more-css-factory-github-token",
  account: "factory",
};

describe("readMacOsKeychainPassword", () => {
  it("invokes /usr/bin/security with expected args and 5s timeout, trimming trailing newline", async () => {
    const calls: Array<{
      file: string;
      args: readonly string[];
      options: { timeout: number; maxBuffer: number };
    }> = [];

    const result = await readMacOsKeychainPassword(SAMPLE_KEYCHAIN, {
      execFile: async (file, args, options) => {
        calls.push({ file, args, options });
        return { stdout: "github_pat_secret_123\n", stderr: "" };
      },
    });

    assert.deepEqual(result, {
      status: "found",
      password: "github_pat_secret_123",
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].file, "/usr/bin/security");
    assert.deepEqual(calls[0].args, [
      "find-generic-password",
      "-a",
      "factory",
      "-s",
      "no-more-css-factory-github-token",
      "-w",
    ]);
    assert.equal(calls[0].options.timeout, 5_000);
  });

  it("returns not_found when stdout is empty or whitespace", async () => {
    const result = await readMacOsKeychainPassword(SAMPLE_KEYCHAIN, {
      execFile: async () => ({ stdout: "   \n", stderr: "" }),
    });

    assert.deepEqual(result, { status: "not_found" });
  });

  it("returns not_found on exit code 44 or 'could not be found' error", async () => {
    const byExitCode = await readMacOsKeychainPassword(SAMPLE_KEYCHAIN, {
      execFile: async () => {
        const error = new Error("Command failed") as Error & {
          code?: number;
          stderr?: string;
        };
        error.code = 44;
        error.stderr = "";
        throw error;
      },
    });
    assert.deepEqual(byExitCode, { status: "not_found" });

    const byMessage = await readMacOsKeychainPassword(SAMPLE_KEYCHAIN, {
      execFile: async () => {
        const error = new Error(
          "security: SecKeychainSearchCopyNext: The specified item could not be found in the keychain."
        ) as Error & { code?: number; stderr?: string };
        error.code = 1;
        error.stderr =
          "security: SecKeychainSearchCopyNext: The specified item could not be found in the keychain.";
        throw error;
      },
    });
    assert.deepEqual(byMessage, { status: "not_found" });
  });

  it("returns single-line error on timeout", async () => {
    const killedTimeout = await readMacOsKeychainPassword(SAMPLE_KEYCHAIN, {
      execFile: async () => {
        const error = new Error("Command timed out") as Error & {
          killed?: boolean;
          signal?: string;
        };
        error.killed = true;
        error.signal = "SIGTERM";
        throw error;
      },
    });
    assert.equal(killedTimeout.status, "error");
    if (killedTimeout.status === "error") {
      assert.match(killedTimeout.reason, /timed out/i);
      assert.equal(killedTimeout.reason.includes("\n"), false);
    }

    const etimedout = await readMacOsKeychainPassword(SAMPLE_KEYCHAIN, {
      execFile: async () => {
        const error = new Error("Timed out") as Error & { code?: string };
        error.code = "ETIMEDOUT";
        throw error;
      },
    });
    assert.equal(etimedout.status, "error");
    if (etimedout.status === "error") {
      assert.match(etimedout.reason, /timed out/i);
      assert.equal(etimedout.reason.includes("\n"), false);
    }
  });

  it("returns single-line error for locked Keychain or unexpected failures without leaking stdout", async () => {
    const result = await readMacOsKeychainPassword(SAMPLE_KEYCHAIN, {
      execFile: async () => {
        const error = new Error("Command failed") as Error & {
          code?: number;
          stderr?: string;
          stdout?: string;
        };
        error.code = 36;
        error.stderr =
          "security: SecKeychainItemCopyContent\nUser interaction is not allowed.";
        error.stdout = "github_pat_never_leak_this";
        throw error;
      },
    });

    assert.equal(result.status, "error");
    if (result.status === "error") {
      assert.equal(result.reason.includes("\n"), false);
      assert.match(result.reason, /User interaction is not allowed/);
      assert.equal(result.reason.includes("github_pat_never_leak_this"), false);
    }
  });
});

describe("resolveFactoryGitHubTokenWithKeychain / resolveOptionalFactoryGitHubTokenWithKeychain", () => {
  it("prefers FACTORY_GITHUB_TOKEN > GITHUB_TOKEN > GH_TOKEN without calling Keychain or warn", async () => {
    let keychainCalls = 0;
    let warnCalls = 0;

    async function readKeychain() {
      keychainCalls += 1;
      return { status: "found" as const, password: "from-keychain" };
    }
    function warn() {
      warnCalls += 1;
    }

    assert.equal(
      await resolveFactoryGitHubTokenWithKeychain({
        env: {
          FACTORY_GITHUB_TOKEN: "pat-factory",
          GITHUB_TOKEN: "pat-github",
          GH_TOKEN: "pat-gh",
        },
        keychain: SAMPLE_KEYCHAIN,
        platform: "darwin",
        readKeychain,
      }),
      "pat-factory"
    );
    assert.equal(
      await resolveOptionalFactoryGitHubTokenWithKeychain({
        env: {
          GITHUB_TOKEN: "pat-github",
          GH_TOKEN: "pat-gh",
        },
        keychain: SAMPLE_KEYCHAIN,
        platform: "darwin",
        readKeychain,
        warn,
      }),
      "pat-github"
    );
    assert.equal(
      await resolveOptionalFactoryGitHubTokenWithKeychain({
        env: { GH_TOKEN: "pat-gh" },
        keychain: SAMPLE_KEYCHAIN,
        platform: "darwin",
        readKeychain,
        warn,
      }),
      "pat-gh"
    );
    assert.equal(keychainCalls, 0);
    assert.equal(warnCalls, 0);
  });

  it("falls back to Keychain on darwin when env vars are unset", async () => {
    assert.equal(
      await resolveFactoryGitHubTokenWithKeychain({
        env: {},
        keychain: SAMPLE_KEYCHAIN,
        platform: "darwin",
        readKeychain: async () => ({
          status: "found",
          password: "github_pat_xyz\n",
        }),
      }),
      "github_pat_xyz"
    );

    assert.equal(
      await resolveOptionalFactoryGitHubTokenWithKeychain({
        env: {},
        keychain: SAMPLE_KEYCHAIN,
        platform: "darwin",
        readKeychain: async () => ({
          status: "found",
          password: "github_pat_xyz\n",
        }),
      }),
      "github_pat_xyz"
    );
  });

  it("skips Keychain on non-darwin platforms or when keychain config is omitted", async () => {
    let keychainCalls = 0;
    let warnCalls = 0;

    async function readKeychain() {
      keychainCalls += 1;
      return { status: "found" as const, password: "should-not-read" };
    }
    function warn() {
      warnCalls += 1;
    }

    await assert.rejects(
      () =>
        resolveFactoryGitHubTokenWithKeychain({
          env: {},
          keychain: SAMPLE_KEYCHAIN,
          platform: "linux",
          readKeychain,
        }),
      /Missing GitHub token.*FACTORY_GITHUB_TOKEN/
    );
    assert.equal(
      await resolveOptionalFactoryGitHubTokenWithKeychain({
        env: {},
        keychain: SAMPLE_KEYCHAIN,
        platform: "linux",
        readKeychain,
        warn,
      }),
      undefined
    );

    await assert.rejects(
      () =>
        resolveFactoryGitHubTokenWithKeychain({
          env: {},
          platform: "darwin",
          readKeychain,
        }),
      /Missing GitHub token.*FACTORY_GITHUB_TOKEN/
    );
    assert.equal(
      await resolveOptionalFactoryGitHubTokenWithKeychain({
        env: {},
        platform: "darwin",
        readKeychain,
        warn,
      }),
      undefined
    );

    assert.equal(keychainCalls, 0);
    assert.equal(warnCalls, 0);
  });

  it("strict resolver aborts with actionable FACTORY_GITHUB_TOKEN and security add-generic-password guidance on not_found or error", async () => {
    await assert.rejects(
      () =>
        resolveFactoryGitHubTokenWithKeychain({
          env: {},
          keychain: SAMPLE_KEYCHAIN,
          platform: "darwin",
          readKeychain: async () => ({ status: "not_found" }),
        }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /FACTORY_GITHUB_TOKEN/);
        assert.ok(
          error.message.includes(
            "security add-generic-password -U -a factory -s no-more-css-factory-github-token -w"
          )
        );
        return true;
      }
    );

    await assert.rejects(
      () =>
        resolveFactoryGitHubTokenWithKeychain({
          env: {},
          keychain: SAMPLE_KEYCHAIN,
          platform: "darwin",
          readKeychain: async () => ({
            status: "error",
            reason: "User interaction is not allowed.",
          }),
        }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /User interaction is not allowed/);
        assert.match(error.message, /FACTORY_GITHUB_TOKEN/);
        assert.ok(
          error.message.includes(
            "security add-generic-password -U -a factory -s no-more-css-factory-github-token -w"
          )
        );
        return true;
      }
    );
  });

  it("optional resolver silently returns undefined on not_found and warns once on error", async () => {
    const warnings: string[] = [];

    assert.equal(
      await resolveOptionalFactoryGitHubTokenWithKeychain({
        env: {},
        keychain: SAMPLE_KEYCHAIN,
        platform: "darwin",
        readKeychain: async () => ({ status: "not_found" }),
        warn: (message) => warnings.push(message),
      }),
      undefined
    );
    assert.equal(warnings.length, 0);

    assert.equal(
      await resolveOptionalFactoryGitHubTokenWithKeychain({
        env: {},
        keychain: SAMPLE_KEYCHAIN,
        platform: "darwin",
        readKeychain: async () => ({
          status: "error",
          reason: "Keychain\nlocked",
        }),
        warn: (message) => warnings.push(message),
      }),
      undefined
    );
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].includes("\n"), false);
    assert.match(warnings[0], /Keychain locked/);
    assert.match(warnings[0], /gh default auth/);
  });
});
