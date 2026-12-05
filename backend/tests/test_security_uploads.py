"""Security tests: file uploads, private file storage and downloads."""
import io
import os
import zipfile

from fastapi.testclient import TestClient
from PIL import Image

from app.config import settings
from app.main import app
from tests.fixtures import bearer_token


def _make_image(fmt: str, trailing: bytes = b"") -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (4, 4), color=(18, 52, 86)).save(buf, format=fmt)
    return buf.getvalue() + trailing


PNG = _make_image("PNG")
JPEG = _make_image("JPEG")
PDF = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF"
EXE = b"MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff\x00\x00" + b"\x00" * 32
HTML = b"<html><script>alert(document.domain)</script></html>"
STRONG = "Qx7!vR2x#Lm9-Track"
UNIT = "PRT-2026-000001"


def _client(username):
    client = TestClient(app)
    return client, {"Authorization": f"Bearer {bearer_token(client, username)}"}


def _upload(client, headers, filename, content, content_type, **overrides):
    data = {"entity_type": "part_unit", "entity_id": UNIT, "doc_type": "photo"}
    data.update(overrides)
    return client.post("/api/attachments/upload", headers=headers, data=data,
                       files={"file": (filename, content, content_type)})


def test_allowed_file_types_are_accepted_and_stored_under_random_names():
    client, headers = _client("operator1")
    for name, content, mime, extension in (("photo.png", PNG, "image/png", ".png"),
                                           ("scan.jpg", JPEG, "image/jpeg", ".jpg"),
                                           ("certificate.pdf", PDF, "application/pdf", ".pdf")):
        response = _upload(client, headers, name, content, mime)
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["url"].startswith("/api/files/attachments/")
        stored_name = body["url"].rsplit("/", 1)[-1]
        assert stored_name.endswith(extension) and len(stored_name) == 32 + len(extension)
        assert name not in body["url"]  # the user's file name never reaches the filesystem
        assert os.path.isfile(os.path.join(settings.STORAGE_DIR, "attachments", stored_name))


def test_files_are_rejected_by_content_not_by_name():
    client, headers = _client("operator1")
    cases = [
        ("trojan.png", EXE, "image/png"),          # executable renamed as an image
        ("payload.pdf", HTML, "application/pdf"),  # HTML renamed as a document
        ("logo.svg", b"<svg onload='alert(1)'>", "image/svg+xml"),
        ("shell.php", b"<?php system($_GET['c']); ?>", "application/x-php"),
        ("data.bin", b"\x00\x01\x02", "application/octet-stream"),
        ("empty.png", b"", "image/png"),
        ("binary.txt", b"text\x00with nulls", "text/plain"),
        ("wrong-mime.png", PNG, "image/jpeg"),     # declared type disagrees with the extension
        ("fake.docx", _zip_without_office_parts(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        ("corrupt.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR" + b"\x00" * 32, "image/png"),
        ("no-extension", PNG, "image/png"),
    ]
    for name, content, mime in cases:
        response = _upload(client, headers, name, content, mime)
        assert response.status_code == 400, f"{name} was accepted: {response.status_code}"

    # Image polyglot payload appended after a valid JPEG/PNG header is stripped by Pillow re-encoding.
    polyglot = _make_image("PNG", trailing=b"<script>alert('xss')</script>")
    res = _upload(client, headers, "polyglot.png", polyglot, "image/png")
    assert res.status_code == 201, res.text
    downloaded = client.get(res.json()["url"], headers=headers)
    assert downloaded.status_code == 200
    assert b"<script>" not in downloaded.content


def _zip_without_office_parts():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr("evil.js", "alert(1)")
    return buffer.getvalue()


def test_oversized_upload_is_rejected():
    client, headers = _client("operator1")
    response = _upload(client, headers, "huge.png", PNG + b"\x00" * (settings.MAX_UPLOAD_BYTES + 1), "image/png")
    assert response.status_code in (400, 413)
    response = client.post("/api/attachments/upload", headers=headers,
                          data={"entity_type": "part_unit", "entity_id": UNIT, "doc_type": "photo"},
                          files={"file": ("huge.png", PNG + b"\x00" * (settings.MAX_UPLOAD_BYTES + 1024 * 1024 + 10), "image/png")})
    assert response.status_code in (400, 413)


def test_upload_requires_a_real_record_and_the_right_role_and_facility():
    client, headers = _client("operator1")
    assert _upload(client, headers, "a.png", PNG, "image/png", entity_id="PRT-DOES-NOT-EXIST").status_code == 400
    assert _upload(client, headers, "a.png", PNG, "image/png", entity_type="widget").status_code == 400
    assert _upload(client, headers, "a.png", PNG, "image/png", doc_type="executable").status_code == 400
    assert _upload(client, headers, "a.png", PNG, "image/png", entity_id="../etc/passwd").status_code == 400

    assert TestClient(app).post("/api/attachments/upload", files={"file": ("a.png", PNG, "image/png")},
                                data={"entity_id": UNIT}).status_code == 401
    viewer = TestClient(app)
    viewer_headers = {"Authorization": f"Bearer {bearer_token(viewer, 'viewer')}"}
    assert _upload(viewer, viewer_headers, "a.png", PNG, "image/png").status_code == 403

    warehouse = TestClient(app)  # assigned WH-CENTRAL; the unit is at PLANT-1
    warehouse_headers = {"Authorization": f"Bearer {bearer_token(warehouse, 'operator2')}"}
    assert _upload(warehouse, warehouse_headers, "a.png", PNG, "image/png").status_code == 403

    # Upload at PLANT-1 succeeds; staff at WH-CENTRAL cannot list or download that file.
    uploaded = _upload(client, headers, "plant1.png", PNG, "image/png").json()
    plant1_list = client.get("/api/attachments?entity_type=part_unit&entity_id=" + UNIT, headers=headers).json()
    assert any(item["id"] == uploaded["id"] for item in plant1_list)
    warehouse_list = warehouse.get("/api/attachments?entity_type=part_unit&entity_id=" + UNIT, headers=warehouse_headers).json()
    assert all(item["id"] != uploaded["id"] for item in warehouse_list)
    assert warehouse.get(uploaded["url"], headers=warehouse_headers).status_code == 404


def test_stored_files_are_private_and_traversal_is_blocked():
    client, headers = _client("operator1")
    stored = _upload(client, headers, "report .pdf", PDF, "application/pdf", doc_type="certificate").json()["url"]

    assert TestClient(app).get(stored).status_code == 401
    download = client.get(stored, headers=headers)
    assert download.status_code == 200 and download.content == PDF
    assert download.headers["x-content-type-options"] == "nosniff"
    assert "sandbox" in download.headers["content-security-policy"]
    assert "no-store" in download.headers["cache-control"]
    assert download.headers["content-type"].startswith("application/pdf")

    for traversal in ("/api/files/attachments/..%2F..%2F..%2Fapp%2Fconfig.py", "/api/files/../.env",
                      "/api/files/..%5C..%5Capp%5Cmain.py", "/api/files/", "/api/files/attachments/"):
        response = client.get(traversal, headers=headers, follow_redirects=False)
        assert response.status_code in (403, 404), f"{traversal} -> {response.status_code}"


def test_bulk_import_validates_file_content():
    client, headers = _client("admin")
    csv_bytes = ("part_number,name,material,lot,serial,origin_location,manufactured_on\n"
                 f"IMP-1,Imported Part,Steel,L-1,S-{__import__('uuid').uuid4().hex[:8]},PLANT-1,20260101\n").encode()
    ok = client.post("/api/parts/bulk-import", headers=headers, files={"file": ("parts.csv", csv_bytes, "text/csv")})
    assert ok.status_code == 200 and ok.json()["imported"] == 1, ok.text

    disguised = client.post("/api/parts/bulk-import", headers=headers, files={"file": ("parts.csv", EXE, "text/csv")})
    assert disguised.status_code == 400
    wrong_type = client.post("/api/parts/bulk-import", headers=headers, files={"file": ("parts.png", PNG, "image/png")})
    assert wrong_type.status_code == 400
