import pytest
from app.qr_payload import (
    build_qr_payload,
    parse_and_verify_qr_payload,
    MalformedPayloadError,
    InvalidVersionError,
    VERSION_TAG
)

TEST_SECRET = "super_secret_hmac_key_for_qr_signing_8_chars_2026"

def test_build_and_verify_valid_payload():
    payload = build_qr_payload(
        part_id="PRT-2026-000123",
        part_number="SH-4521",
        revision="B",
        part_name="Drive Shaft",
        material="EN8",
        lot="L-0911",
        serial="SN-00123",
        quantity=1,
        origin_location="PLANT-1",
        manufactured_on="20261120",
        secret=TEST_SECRET
    )
    
    assert payload.startswith("PT1|PRT-2026-000123|")
    assert len(payload.split("|")) == 12
    
    data, is_valid = parse_and_verify_qr_payload(payload, TEST_SECRET)
    assert is_valid is True
    assert data["version"] == VERSION_TAG
    assert data["part_id"] == "PRT-2026-000123"
    assert data["part_number"] == "SH-4521"
    assert data["part_name"] == "Drive Shaft"
    assert data["quantity"] == 1
    assert len(data["signature"]) == 8

def test_tampered_payload_field():
    payload = build_qr_payload(
        part_id="PRT-2026-000123",
        part_number="SH-4521",
        revision="B",
        part_name="Drive Shaft",
        material="EN8",
        lot="L-0911",
        serial="SN-00123",
        quantity=1,
        origin_location="PLANT-1",
        manufactured_on="20261120",
        secret=TEST_SECRET
    )
    
    # Tamper part_number
    tampered = payload.replace("SH-4521", "SH-9999")
    data, is_valid = parse_and_verify_qr_payload(tampered, TEST_SECRET)
    assert is_valid is False
    assert data["part_number"] == "SH-9999"

def test_tampered_signature():
    payload = build_qr_payload(
        part_id="PRT-2026-000123",
        part_number="SH-4521",
        revision="B",
        part_name="Drive Shaft",
        material="EN8",
        lot="L-0911",
        serial="SN-00123",
        quantity=1,
        origin_location="PLANT-1",
        manufactured_on="20261120",
        secret=TEST_SECRET
    )
    
    parts = payload.split("|")
    parts[-1] = "00000000"  # Tampered signature
    tampered = "|".join(parts)
    
    data, is_valid = parse_and_verify_qr_payload(tampered, TEST_SECRET)
    assert is_valid is False

def test_wrong_version():
    payload = "PT2|PRT-2026-000123|SH-4521|B|Drive Shaft|EN8|L-0911|SN-00123|1|PLANT-1|20261120|9F3A2C1D"
    with pytest.raises(InvalidVersionError):
        parse_and_verify_qr_payload(payload, TEST_SECRET)

def test_truncated_payload():
    payload = "PT1|PRT-2026-000123|SH-4521|B|Drive Shaft"
    with pytest.raises(MalformedPayloadError):
        parse_and_verify_qr_payload(payload, TEST_SECRET)

def test_malformed_empty_payload():
    with pytest.raises(MalformedPayloadError):
        parse_and_verify_qr_payload("", TEST_SECRET)

def test_payload_contains_pipe_field():
    with pytest.raises(MalformedPayloadError):
        build_qr_payload(
            part_id="PRT|123",
            part_number="SH-4521",
            revision="B",
            part_name="Drive Shaft",
            material="EN8",
            lot="L-0911",
            serial="SN-00123",
            quantity=1,
            origin_location="PLANT-1",
            manufactured_on="20261120",
            secret=TEST_SECRET
        )
