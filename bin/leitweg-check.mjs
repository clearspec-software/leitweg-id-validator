#!/usr/bin/env node
/**
 * CLI for leitweg-id-validator
 * Usage:
 *   leitweg-check <value> [--type leitweg|vat|iban] [--json]
 *   leitweg-check --compute <grob[-fein]> [--json]
 */

import {
  computeLeitwegCheckDigits,
  validateGermanVatId,
  validateLeitwegId,
  validateSepaIban,
} from "../js/leitweg.mjs";

function printHelp() {
  console.log(`leitweg-check - Zero-dependency German e-invoicing validator

Usage:
  leitweg-check <value> [--type leitweg|vat|iban] [--json]
  leitweg-check --compute <grob[-fein]> [--json]

Options:
  --type <mode>   Validation mode: leitweg (default), vat, or iban
  --compute       Compute ISO/IEC 7064 Mod-97-10 check digits for a Leitweg-ID body
  --json          Output machine-readable JSON
  -h, --help      Show this help message

Exit codes:
  0  Valid input (or help displayed)
  1  Invalid input or usage error`);
}

function parseArgs(argv) {
  const options = {
    type: "leitweg",
    json: false,
    compute: false,
    help: false,
    positional: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      options.help = true;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--compute") {
      options.compute = true;
    } else if (arg === "--type") {
      const next = argv[i + 1];
      if (!next) {
        throw new Error("Missing value for --type (expected leitweg, vat, or iban).");
      }
      options.type = next.toLowerCase();
      i += 1;
    } else if (arg.startsWith("--type=")) {
      options.type = arg.slice("--type=".length).toLowerCase();
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      options.positional.push(arg);
    }
  }

  return options;
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }

  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  if (opts.positional.length === 0) {
    console.error("Error: Missing input value. Run with --help for usage.");
    process.exit(1);
  }

  const input = opts.positional.join(" ");

  if (opts.compute) {
    try {
      const normalizedBody = input.trim().toUpperCase();
      const checkDigits = computeLeitwegCheckDigits(normalizedBody);
      const leitwegId = `${normalizedBody}-${checkDigits}`;
      const payload = { valid: true, body: normalizedBody, checkDigits, leitwegId };
      if (opts.json) {
        console.log(JSON.stringify(payload, null, 2));
      } else {
        console.log(`OK  ${leitwegId} (check digits: ${checkDigits})`);
      }
      process.exit(0);
    } catch (err) {
      if (opts.json) {
        console.log(JSON.stringify({ valid: false, error: err.message }, null, 2));
      } else {
        console.error(`INVALID  ${err.message}`);
      }
      process.exit(1);
    }
  }

  let result;
  if (opts.type === "leitweg") {
    result = validateLeitwegId(input);
  } else if (opts.type === "vat") {
    result = validateGermanVatId(input);
  } else if (opts.type === "iban") {
    result = validateSepaIban(input);
  } else {
    console.error(`Error: Unsupported --type "${opts.type}". Expected leitweg, vat, or iban.`);
    process.exit(1);
  }

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.valid) {
    const label = opts.type === "iban" ? result.formatted : result.normalized;
    const extra = opts.type === "leitweg" ? ` (level: ${result.level})` : "";
    console.log(`VALID  ${label}${extra}`);
  } else {
    console.error(`INVALID  ${result.error}`);
  }

  process.exit(result.valid ? 0 : 1);
}

main();
