/**
 * Zero-dependency German e-invoicing validators:
 * - Leitweg-ID (XRechnung 3.0.2 BT-10, ISO/IEC 7064 Mod-97-10)
 * - German USt-IdNr (VAT ID)
 * - SEPA IBAN (ISO 13616 Mod-97)
 *
 * Copyright (c) 2026 ClearSpec Software (MIT License)
 */

const LEITWEG_BODY_RE = /^(\d{2,12})(?:-([A-Z0-9]{1,30}))?$/;
const LEITWEG_FULL_RE = /^(\d{2,12})(?:-([A-Z0-9]{1,30}))?-(\d{2})$/;
const GERMAN_VAT_RE = /^DE([1-9]\d{8})$/;
const IBAN_BASIC_RE = /^([A-Z]{2})(\d{2})([A-Z0-9]+)$/;

export const SEPA_IBAN_LENGTHS = Object.freeze({
  AD: 24,
  AT: 20,
  BE: 16,
  BG: 22,
  CH: 21,
  CY: 28,
  CZ: 24,
  DE: 22,
  DK: 18,
  EE: 20,
  ES: 24,
  FI: 18,
  FR: 27,
  GB: 22,
  GR: 27,
  HR: 21,
  HU: 28,
  IE: 22,
  IS: 26,
  IT: 27,
  LI: 21,
  LT: 20,
  LU: 20,
  LV: 21,
  MC: 27,
  MT: 31,
  NL: 18,
  NO: 15,
  PL: 28,
  PT: 25,
  RO: 24,
  SE: 24,
  SI: 19,
  SK: 24,
  SM: 27,
  VA: 22,
});

/**
 * Compute digitString mod 97 without floating-point overflow.
 * @param {string} digitString
 * @returns {number}
 */
export function mod97(digitString) {
  let remainder = 0;
  for (let i = 0; i < digitString.length; i += 1) {
    const digit = digitString.charCodeAt(i) - 48;
    if (digit < 0 || digit > 9) {
      throw new Error(`Invalid digit in mod97 input: "${digitString[i]}"`);
    }
    remainder = (remainder * 10 + digit) % 97;
  }
  return remainder;
}

/**
 * Expand uppercase A-Z to 10..35 per ISO/IEC 7064 / ISO 13616.
 * @param {string} value
 * @returns {string}
 */
export function alphanumericToDigits(value) {
  let result = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      result += value[i];
    } else if (code >= 65 && code <= 90) {
      result += String(code - 55);
    } else {
      throw new Error(`Unsupported character for ISO 7064 conversion: "${value[i]}"`);
    }
  }
  return result;
}

/**
 * Classify administrative level from the Leitweg-ID Grobadressierung.
 * @param {string} grob
 * @returns {"federal"|"state"|"district"|"municipality"}
 */
function classifyLeitwegLevel(grob) {
  if (grob.startsWith("99")) {
    return "federal";
  }
  if (grob.length === 2) {
    return "state";
  }
  if (grob.length <= 5) {
    return "district";
  }
  return "municipality";
}

/**
 * Compute the 2-digit ISO/IEC 7064 Mod-97-10 check digits for a Leitweg-ID body
 * (e.g. "04011000-1234512345" or "04011000").
 * @param {string} body
 * @returns {string}
 */
export function computeLeitwegCheckDigits(body) {
  if (typeof body !== "string") {
    throw new TypeError("Leitweg-ID body must be a string.");
  }
  const normalized = body.trim().toUpperCase();
  const match = LEITWEG_BODY_RE.exec(normalized);
  if (!match) {
    throw new Error(
      "Invalid Leitweg-ID body. Expected <Grob: 2..12 digits> or <Grob>-<Fein: 1..30 A-Z0-9>."
    );
  }
  const [, grob, fein = ""] = match;
  const numeric = `${alphanumericToDigits(grob + fein)}00`;
  const check = 98 - mod97(numeric);
  return String(check).padStart(2, "0");
}

/**
 * Build a complete, checksum-valid Leitweg-ID from Grob and optional Fein.
 * @param {string} grob
 * @param {string|null|undefined} [fein]
 * @returns {string}
 */
export function formatLeitwegId(grob, fein = "") {
  if (typeof grob !== "string") {
    throw new TypeError("Leitweg-ID Grob must be a string.");
  }
  const grobNorm = grob.trim();
  const feinNorm = fein == null ? "" : String(fein).trim().toUpperCase();
  const body = feinNorm ? `${grobNorm}-${feinNorm}` : grobNorm;
  const checkDigits = computeLeitwegCheckDigits(body);
  return `${body}-${checkDigits}`;
}

/**
 * Validate a German XRechnung Leitweg-ID (BT-10) using ISO/IEC 7064 Mod-97-10.
 * @param {string} id
 * @returns {{
 *   valid: boolean,
 *   normalized: string|null,
 *   grob: string|null,
 *   fein: string|null,
 *   checkDigits: string|null,
 *   expectedCheckDigits: string|null,
 *   level: "federal"|"state"|"district"|"municipality"|null,
 *   error: string|null
 * }}
 */
export function validateLeitwegId(id) {
  if (typeof id !== "string") {
    return {
      valid: false,
      normalized: null,
      grob: null,
      fein: null,
      checkDigits: null,
      expectedCheckDigits: null,
      level: null,
      error: "Leitweg-ID must be a string.",
    };
  }

  const normalized = id.trim().toUpperCase();
  if (!normalized) {
    return {
      valid: false,
      normalized: "",
      grob: null,
      fein: null,
      checkDigits: null,
      expectedCheckDigits: null,
      level: null,
      error: "Leitweg-ID must not be empty.",
    };
  }

  const match = LEITWEG_FULL_RE.exec(normalized);
  if (!match) {
    return {
      valid: false,
      normalized,
      grob: null,
      fein: null,
      checkDigits: null,
      expectedCheckDigits: null,
      level: null,
      error:
        "Invalid Leitweg-ID format. Expected <Grob: 2..12 digits>[-<Fein: 1..30 A-Z0-9>]-<2 check digits>.",
    };
  }

  const [, grob, feinRaw, checkDigits] = match;
  const fein = feinRaw ?? null;
  const body = fein ? `${grob}-${fein}` : grob;
  const expectedCheckDigits = computeLeitwegCheckDigits(body);
  const fullNumeric = `${alphanumericToDigits(grob + (fein ?? ""))}${checkDigits}`;
  const isMod97Valid = mod97(fullNumeric) === 1 && checkDigits === expectedCheckDigits;
  const level = classifyLeitwegLevel(grob);

  if (!isMod97Valid) {
    return {
      valid: false,
      normalized,
      grob,
      fein,
      checkDigits,
      expectedCheckDigits,
      level,
      error: `Invalid ISO/IEC 7064 Mod-97-10 check digits (got ${checkDigits}, expected ${expectedCheckDigits}).`,
    };
  }

  return {
    valid: true,
    normalized,
    grob,
    fein,
    checkDigits,
    expectedCheckDigits,
    level,
    error: null,
  };
}

/**
 * Validate a German VAT ID (USt-IdNr): DE followed by 9 digits (first digit 1-9).
 * @param {string} vat
 * @returns {{
 *   valid: boolean,
 *   normalized: string|null,
 *   countryCode: string|null,
 *   number: string|null,
 *   error: string|null
 * }}
 */
export function validateGermanVatId(vat) {
  if (typeof vat !== "string") {
    return {
      valid: false,
      normalized: null,
      countryCode: null,
      number: null,
      error: "German VAT ID must be a string.",
    };
  }

  const normalized = vat.replace(/\s+/g, "").toUpperCase();
  if (!normalized) {
    return {
      valid: false,
      normalized: "",
      countryCode: null,
      number: null,
      error: "German VAT ID must not be empty.",
    };
  }

  const match = GERMAN_VAT_RE.exec(normalized);
  if (!match) {
    return {
      valid: false,
      normalized,
      countryCode: normalized.startsWith("DE") ? "DE" : null,
      number: null,
      error: "Invalid German USt-IdNr format. Expected DE followed by 9 digits (first digit 1-9).",
    };
  }

  return {
    valid: true,
    normalized,
    countryCode: "DE",
    number: match[1],
    error: null,
  };
}

/**
 * Validate a SEPA IBAN using ISO 13616 country lengths and Mod-97 check.
 * @param {string} iban
 * @returns {{
 *   valid: boolean,
 *   normalized: string|null,
 *   formatted: string|null,
 *   countryCode: string|null,
 *   checkDigits: string|null,
 *   bban: string|null,
 *   error: string|null
 * }}
 */
export function validateSepaIban(iban) {
  if (typeof iban !== "string") {
    return {
      valid: false,
      normalized: null,
      formatted: null,
      countryCode: null,
      checkDigits: null,
      bban: null,
      error: "IBAN must be a string.",
    };
  }

  const normalized = iban.replace(/\s+/g, "").toUpperCase();
  if (!normalized) {
    return {
      valid: false,
      normalized: "",
      formatted: null,
      countryCode: null,
      checkDigits: null,
      bban: null,
      error: "IBAN must not be empty.",
    };
  }

  const match = IBAN_BASIC_RE.exec(normalized);
  if (!match) {
    return {
      valid: false,
      normalized,
      formatted: null,
      countryCode: null,
      checkDigits: null,
      bban: null,
      error: "Invalid IBAN syntax. Expected 2-letter country code, 2 check digits, and alphanumeric BBAN.",
    };
  }

  const [, countryCode, checkDigits, bban] = match;
  const expectedLength = SEPA_IBAN_LENGTHS[countryCode];
  if (!expectedLength) {
    return {
      valid: false,
      normalized,
      formatted: null,
      countryCode,
      checkDigits,
      bban,
      error: `Unsupported or non-SEPA IBAN country code: ${countryCode}.`,
    };
  }

  if (normalized.length !== expectedLength) {
    return {
      valid: false,
      normalized,
      formatted: null,
      countryCode,
      checkDigits,
      bban,
      error: `Invalid IBAN length for ${countryCode} (got ${normalized.length}, expected ${expectedLength}).`,
    };
  }

  const rearranged = `${bban}${countryCode}${checkDigits}`;
  const isMod97Valid = mod97(alphanumericToDigits(rearranged)) === 1;
  const formatted = normalized.replace(/(.{4})(?=.)/g, "$1 ");

  if (!isMod97Valid) {
    return {
      valid: false,
      normalized,
      formatted,
      countryCode,
      checkDigits,
      bban,
      error: "Invalid ISO 13616 Mod-97 IBAN checksum.",
    };
  }

  return {
    valid: true,
    normalized,
    formatted,
    countryCode,
    checkDigits,
    bban,
    error: null,
  };
}
