import hmac
import hashlib
import secrets
from typing import Dict, Any, Tuple

VERSION_TAG = "PT1"
SECURE_VERSION_TAG = "PT2"

class QRPayloadError(Exception):
    pass

class TamperedPayloadError(QRPayloadError):
    pass

class InvalidVersionError(QRPayloadError):
    pass

class MalformedPayloadError(QRPayloadError):
    pass

def generate_signature(fields_joined: str, secret: str) -> str:
    """Generate 8-character hex HMAC-SHA256 signature."""
    signature = hmac.new(
        secret.encode("utf-8"),
        fields_joined.encode("utf-8"),
        hashlib.sha256
    ).hexdigest()[:8].upper()
    return signature

def generate_qr_token() -> str:
    """Generate a cryptographic, non-guessable URL-safe opaque token."""
    return f"QRT-{secrets.token_urlsafe(18)}"

def build_secure_qr_payload(qr_token: str, secret: str) -> str:
    """
    Constructs non-sensitive signed QR payload referencing an opaque DB token:
    PT2|QRT-<random_24_chars>|<8_CHAR_HMAC>
    Zero sensitive part metadata is exposed inside the printed QR code.
    """
    clean_token = str(qr_token).strip()
    if not clean_token or "|" in clean_token:
        raise MalformedPayloadError("Invalid QR token")
    body = f"{SECURE_VERSION_TAG}|{clean_token}"
    sig = generate_signature(body, secret)
    return f"{body}|{sig}"

def build_qr_payload(
    part_id: str,
    part_number: str,
    revision: str,
    part_name: str,
    material: str,
    lot: str,
    serial: str,
    quantity: int,
    origin_location: str,
    manufactured_on: str, # Format: YYYYMMDD
    secret: str
) -> str:
    """
    Constructs legacy PT1 pipe-delimited payload (kept for compatibility with legacy /parts):
    PT1|PRT-2026-000123|SH-4521|B|Drive Shaft|EN8|L-0911|SN-00123|1|PLANT-1|20261120|9F3A2C1D
    """
    fields = [
        VERSION_TAG,
        str(part_id).strip(),
        str(part_number).strip(),
        str(revision).strip(),
        str(part_name).strip(),
        str(material).strip(),
        str(lot).strip(),
        str(serial).strip(),
        str(quantity).strip(),
        str(origin_location).strip(),
        str(manufactured_on).strip(),
    ]

    for f in fields:
        if "|" in f:
            raise MalformedPayloadError(f"Field contains invalid character '|': {f}")

    fields_joined = "|".join(fields)
    sig = generate_signature(fields_joined, secret)
    return f"{fields_joined}|{sig}"

def parse_and_verify_qr_payload(
    payload_str: str,
    secret: str,
    previous_secrets=None,
) -> Tuple[Dict[str, Any], bool]:
    """
    Parses PT2 (opaque signed token) or PT1 (legacy) payload and verifies HMAC-SHA256 signature.
    ``previous_secrets`` are retired signing secrets that are accepted for verification only so
    labels printed before a key rotation keep scanning.
    Returns (data_dict, is_valid).
    Raises specific exceptions on malformed format or bad version.
    """
    if not payload_str or not isinstance(payload_str, str):
        raise MalformedPayloadError("Payload must be a non-empty string.")
    if len(payload_str) > 512:
        raise MalformedPayloadError("Payload is too long to be a valid QR code.")

    def _signature_matches(body: str, embedded_sig: str) -> bool:
        if hmac.compare_digest(embedded_sig, generate_signature(body, secret)):
            return True
        for previous in previous_secrets or []:
            if previous and hmac.compare_digest(embedded_sig, generate_signature(body, previous)):
                return True
        return False

    clean_payload = payload_str.strip()
    parts = clean_payload.split("|")
    version = parts[0]

    # PT2 secure non-guessable token reference: PT2|<qr_token>|<sig8>
    if version == SECURE_VERSION_TAG:
        if len(parts) == 12:
            raise InvalidVersionError(f"Unsupported 12-field QR payload version: '{version}'.")
        if len(parts) != 3:
            raise MalformedPayloadError(f"Expected 3 pipe-separated fields for PT2, got {len(parts)}.")
        qr_token = parts[1].strip()
        embedded_sig = parts[2].strip().upper()
        if not qr_token:
            raise MalformedPayloadError("Empty QR token in PT2 payload.")
        body = f"{SECURE_VERSION_TAG}|{qr_token}"
        is_valid = _signature_matches(body, embedded_sig)
        return {
            "version": SECURE_VERSION_TAG,
            "qr_token": qr_token,
            "signature": embedded_sig,
            "signature_valid": is_valid,
        }, is_valid

    if version != VERSION_TAG:
        raise InvalidVersionError(f"Unsupported QR payload version: '{version}'. Expected '{SECURE_VERSION_TAG}' or '{VERSION_TAG}'.")

    if len(parts) != 12:
        raise MalformedPayloadError(f"Expected 12 pipe-separated fields, got {len(parts)}.")

    data_parts = parts[:11]
    embedded_signature = parts[11].upper()

    fields_joined = "|".join(data_parts)

    is_valid = _signature_matches(fields_joined, embedded_signature)

    try:
        qty = int(data_parts[8])
    except ValueError:
        raise MalformedPayloadError(f"Quantity must be integer, got '{data_parts[8]}'")

    data = {
        "version": version,
        "part_id": data_parts[1],
        "part_number": data_parts[2],
        "revision": data_parts[3],
        "part_name": data_parts[4],
        "material": data_parts[5],
        "lot": data_parts[6],
        "serial": data_parts[7],
        "quantity": qty,
        "origin_location": data_parts[9],
        "manufactured_on": data_parts[10],
        "signature": embedded_signature,
        "signature_valid": is_valid
    }

    return data, is_valid
