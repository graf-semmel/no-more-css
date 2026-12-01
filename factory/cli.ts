import path from "node:path";
import { fileURLToPath } from "node:url";
import { getFactoryStatus, startFactory } from "./runner.ts";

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
      "  start    Work ready unblocked tickets serially in deterministic <spec>/<NN> order",
      "  status   Show queue state, active run, and live agent activity",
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
    await startFactory(REPO_ROOT);
    return;
  }

  if (command === "status") {
    const status = await getFactoryStatus(REPO_ROOT);
    console.log(status.formatted);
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
