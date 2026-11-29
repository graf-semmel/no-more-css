import path from "node:path";
import { fileURLToPath } from "node:url";
import { runSingleTicket } from "./runner.ts";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

function printUsage(): void {
  console.log(
    [
      "Usage: node factory/cli.ts <command>",
      "",
      "Commands:",
      "  start    Fetch origin/main and run the first ready unblocked ticket to a green PR",
      "  --help   Show this help message",
    ].join("\n")
  );
}

async function main(): Promise<void> {
  const [command] = process.argv.slice(2);

  if (!command || command === "--help" || command === "-h") {
    printUsage();
    return;
  }

  if (command === "start") {
    await runSingleTicket(REPO_ROOT);
    return;
  }

  console.error(`Unknown factory command: ${command}`);
  printUsage();
  process.exitCode = 1;
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`factory error: ${message}`);
  process.exitCode = 1;
});
