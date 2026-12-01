import path from "node:path";
import { fileURLToPath } from "node:url";
import { getFactoryStatus, startFactory, unblockTicket } from "./runner.ts";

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
      "  start             Work ready unblocked tickets serially in deterministic <spec>/<NN> order",
      "  status            Show queue state, active run, and live agent activity",
      "  unblock <ticket>  Clear blocked state and ignore closed unmerged PR(s) for a ticket",
      "  --help            Show this help message",
    ].join("\n")
  );
}

async function main(): Promise<void> {
  const [command, argument] = process.argv.slice(2);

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

  if (command === "unblock") {
    if (!argument) {
      console.error("Missing <ticket> argument for unblock.");
      printUsage();
      process.exitCode = 1;
      return;
    }
    const result = await unblockTicket(REPO_ROOT, argument);
    const ignoredSummary =
      result.ignoredPrNumbers.length > 0
        ? ` Ignored closed PR(s): ${result.ignoredPrNumbers
            .map((num) => `#${num}`)
            .join(", ")}.`
        : "";
    const stateSummary =
      result.resultingState === "ready"
        ? "Ready for the next factory start."
        : `Current state is "${result.resultingState}"${
            result.resultingReason ? ` (${result.resultingReason})` : ""
          }.`;
    console.log(
      `Unblocked ${result.ticket.id}.${ignoredSummary} ${stateSummary}`
    );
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
