import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  alphanumericToDigits,
  computeLeitwegCheckDigits,
  formatLeitwegId,
  mod97,
  validateGermanVatId,
  validateLeitwegId,
  validateSepaIban,
} from "../js/leitweg.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..");
const CLI_PATH = join(REPO_ROOT, "bin", "leitweg-check.mjs");

test("validates official municipal Leitweg-ID (04011000-1234512345-06)", () => {
  const res = validateLeitwegId("04011000-1234512345-06");
  assert.equal(res.valid, true);
  assert.equal(res.normalized, "04011000-1234512345-06");
  assert.equal(res.grob, "04011000");
  assert.equal(res.fein, "1234512345");
  assert.equal(res.checkDigits, "06");
  assert.equal(res.expectedCheckDigits, "06");
  assert.equal(res.level, "municipality");
  assert.equal(res.error, null);
});

test("validates federal Leitweg-ID (991-12345-73)", () => {
  const res = validateLeitwegId("991-12345-73");
  assert.equal(res.valid, true);
  assert.equal(res.grob, "991");
  assert.equal(res.fein, "12345");
  assert.equal(res.checkDigits, "73");
  assert.equal(res.level, "federal");
});

test("validates state-level Leitweg-ID with alphanumeric Fein (02-AB12C34-23)", () => {
  const res = validateLeitwegId("02-AB12C34-23");
  assert.equal(res.valid, true);
  assert.equal(res.grob, "02");
  assert.equal(res.fein, "AB12C34");
  assert.equal(res.checkDigits, "23");
  assert.equal(res.level, "state");
});

test("validates district-level Leitweg-ID", () => {
  const id = formatLeitwegId("05315", "998877");
  const res = validateLeitwegId(id);
  assert.equal(res.valid, true);
  assert.equal(res.level, "district");
});

test("validates two-part Leitweg-ID without Fein (04011000-45)", () => {
  const res = validateLeitwegId("04011000-45");
  assert.equal(res.valid, true);
  assert.equal(res.grob, "04011000");
  assert.equal(res.fein, null);
  assert.equal(res.checkDigits, "45");
  assert.equal(res.level, "municipality");
});

test("normalizes surrounding whitespace and lowercase letters in Leitweg-ID", () => {
  const res = validateLeitwegId("  02-ab12c34-23 \n");
  assert.equal(res.valid, true);
  assert.equal(res.normalized, "02-AB12C34-23");
  assert.equal(res.fein, "AB12C34");
});

test("rejects Leitweg-ID with tampered check digits and reports expected check digits", () => {
  const res = validateLeitwegId("04011000-1234512345-07");
  assert.equal(res.valid, false);
  assert.equal(res.checkDigits, "07");
  assert.equal(res.expectedCheckDigits, "06");
  assert.match(res.error, /Mod-97-10/);
});

test("rejects Leitweg-ID with tampered body character", () => {
  const res = validateLeitwegId("04011000-1234512346-06");
  assert.equal(res.valid, false);
  assert.notEqual(res.checkDigits, res.expectedCheckDigits);
});

test("rejects malformed Leitweg-ID inputs", () => {
  const invalidSamples = [
    null,
    12345,
    "",
    "   ",
    "1-12",
    "0401100012345-12",
    "04011000-12345-1",
    "04011000-ABC_123-06",
    "04011000-A-B-06",
    `04011000-${"A".repeat(31)}-06`,
  ];
  for (const sample of invalidSamples) {
    const res = validateLeitwegId(sample);
    assert.equal(res.valid, false, `Expected invalid for ${JSON.stringify(sample)}`);
    assert.ok(res.error);
  }
});

test("round-trips computeLeitwegCheckDigits and formatLeitwegId across levels", () => {
  const vectors = [
    ["991", "12345"],
    ["993", "BUND2027"],
    ["11", "SENAT01"],
    ["05315", "KASSE99"],
    ["04011000", "1234512345"],
    ["04011000", ""],
    ["091620000000", "MUNICH2027"],
  ];
  for (const [grob, fein] of vectors) {
    const full = formatLeitwegId(grob, fein || null);
    const body = fein ? `${grob}-${fein}` : grob;
    assert.equal(full, `${body}-${computeLeitwegCheckDigits(body)}`);
    const check = validateLeitwegId(full);
    assert.equal(check.valid, true, `Round-trip failed for ${full}`);
  }
});

test("computeLeitwegCheckDigits throws on invalid body", () => {
  assert.throws(() => computeLeitwegCheckDigits(12345), TypeError);
  assert.throws(() => computeLeitwegCheckDigits("1"), Error);
  assert.throws(() => computeLeitwegCheckDigits("04011000-BAD_CHAR"), Error);
});

test("validates German USt-IdNr (VAT ID) with normalization", () => {
  const res1 = validateGermanVatId("DE123456789");
  assert.equal(res1.valid, true);
  assert.equal(res1.normalized, "DE123456789");
  assert.equal(res1.countryCode, "DE");
  assert.equal(res1.number, "123456789");

  const res2 = validateGermanVatId(" de 987 654 321 ");
  assert.equal(res2.valid, true);
  assert.equal(res2.normalized, "DE987654321");
});

test("rejects invalid German USt-IdNr including all-zero and leading-zero", () => {
  const invalidVats = [
    null,
    "",
    "DE000000000",
    "DE012345678",
    "DE12345678",
    "DE1234567890",
    "AT123456789",
    "DE12345678A",
  ];
  for (const vat of invalidVats) {
    const res = validateGermanVatId(vat);
    assert.equal(res.valid, false, `Expected invalid VAT: ${JSON.stringify(vat)}`);
  }
});

test("validates SEPA IBANs across DE, AT, CH, FR, NL", () => {
  const validIbans = [
    ["DE89 3704 0044 0532 0130 00", "DE"],
    ["AT61 1904 3002 3457 3201", "AT"],
    ["CH93 0076 2011 6238 5295 7", "CH"],
    ["FR14 2004 1010 0505 0001 3M02 606", "FR"],
    ["nl91 abna 0417 1643 00", "NL"],
  ];
  for (const [iban, country] of validIbans) {
    const res = validateSepaIban(iban);
    assert.equal(res.valid, true, `Expected valid IBAN: ${iban}`);
    assert.equal(res.countryCode, country);
    assert.equal(res.error, null);
  }
});

test("rejects SEPA IBAN with tampered check digit or wrong length or non-SEPA country", () => {
  assert.equal(validateSepaIban("DE88 3704 0044 0532 0130 00").valid, false);
  assert.equal(validateSepaIban("DE89 3704 0044 0532 0130").valid, false);
  assert.equal(validateSepaIban("US89 3704 0044 0532 0130 00").valid, false);
  assert.equal(validateSepaIban("").valid, false);
  assert.equal(validateSepaIban(null).valid, false);
});

test("helper functions mod97 and alphanumericToDigits enforce character constraints", () => {
  assert.equal(alphanumericToDigits("AZ09"), "103509");
  assert.equal(mod97("98"), 1);
  assert.throws(() => mod97("12A"), Error);
  assert.throws(() => alphanumericToDigits("ab"), Error);
});

test("Node CLI exits 0 with valid JSON for valid Leitweg-ID", () => {
  const proc = spawnSync(process.execPath, [CLI_PATH, "04011000-1234512345-06", "--json"], {
    encoding: "utf8",
  });
  assert.equal(proc.status, 0);
  const parsed = JSON.parse(proc.stdout);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.level, "municipality");
});

test("Node CLI exits 1 with JSON error for tampered Leitweg-ID", () => {
  const proc = spawnSync(process.execPath, [CLI_PATH, "04011000-1234512345-99", "--json"], {
    encoding: "utf8",
  });
  assert.equal(proc.status, 1);
  const parsed = JSON.parse(proc.stdout);
  assert.equal(parsed.valid, false);
  assert.equal(parsed.expectedCheckDigits, "06");
});

test("Node CLI supports --type vat, --type iban, and --compute", () => {
  const vatProc = spawnSync(process.execPath, [CLI_PATH, "DE123456789", "--type", "vat", "--json"], {
    encoding: "utf8",
  });
  assert.equal(vatProc.status, 0);
  assert.equal(JSON.parse(vatProc.stdout).valid, true);

  const ibanProc = spawnSync(
    process.execPath,
    [CLI_PATH, "DE89 3704 0044 0532 0130 00", "--type", "iban", "--json"],
    { encoding: "utf8" }
  );
  assert.equal(ibanProc.status, 0);
  assert.equal(JSON.parse(ibanProc.stdout).countryCode, "DE");

  const compProc = spawnSync(process.execPath, [CLI_PATH, "--compute", "991-12345", "--json"], {
    encoding: "utf8",
  });
  assert.equal(compProc.status, 0);
  assert.equal(JSON.parse(compProc.stdout).leitwegId, "991-12345-73");
});

test("privacy red-team scan: zero local paths, personal emails, secrets, CJK text, or non-brand git author", () => {
  const ignoredDirs = new Set([".git", "node_modules", "__pycache__"]);
  const ignoredFiles = new Set(["\u7ed3\u679c\u5361.md"]);

  const forbiddenPatterns = [
    { name: "macOS home path", re: new RegExp("/" + "Users/") },
    { name: "Windows home path", re: new RegExp("C:\\\\" + "Users\\\\", "i") },
    { name: "personal webmail", re: /@(gmail|qq|163|126|hotmail|outlook)\.com/i },
    { name: "GitHub token", re: new RegExp("(ghp" + "_|gho" + "_|github_pat" + "_)[A-Za-z0-9_]+") },
    { name: "API secret prefix", re: new RegExp("(sk-" + "live|sk-" + "proj|AKIA[0-9A-Z]{16}|xoxb" + "-)") },
    { name: "CJK characters", re: /[\u4e00-\u9fff]/ },
  ];

  function walk(dir) {
    const entries = readdirSync(dir);
    const files = [];
    for (const entry of entries) {
      if (ignoredDirs.has(entry) || ignoredFiles.has(entry)) {
        continue;
      }
      const fullPath = join(dir, entry);
      if (statSync(fullPath).isDirectory()) {
        files.push(...walk(fullPath));
      } else {
        files.push(fullPath);
      }
    }
    return files;
  }

  const files = walk(REPO_ROOT);
  assert.ok(files.length >= 6, "Expected repository files to scan");

  for (const file of files) {
    const content = readFileSync(file, "utf8");
    for (const { name, re } of forbiddenPatterns) {
      assert.equal(re.test(content), false, `Privacy scan failed (${name}) in ${file}`);
    }
  }

  const gitName = execFileSync("git", ["config", "--local", "user.name"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  }).trim();
  const gitEmail = execFileSync("git", ["config", "--local", "user.email"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  }).trim();

  assert.equal(gitName, "ClearSpec Software");
  assert.equal(gitEmail, "support@zugferdbatch.com");
});
