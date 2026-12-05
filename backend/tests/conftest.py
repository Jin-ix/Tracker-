"""Pytest configuration forcing an isolated ephemeral SQLite test database and storage directory.

No test in this suite can reach a real database: the connection string, storage directory and
environment are replaced before any application module is imported.
"""
import os
import sys
import shutil
import tempfile
import pytest

_TEST_ROOT = tempfile.mkdtemp(prefix="tracker_pytest_")
_TEST_DB_PATH = os.path.join(_TEST_ROOT, "test_tracker.db").replace("\\", "/")
_TEST_STORAGE_DIR = os.path.join(_TEST_ROOT, "storage_data")
os.makedirs(_TEST_STORAGE_DIR, exist_ok=True)

# Override environment variables BEFORE any app.* imports load Settings or create SQLAlchemy engine.
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB_PATH}"
os.environ["STORAGE_DIR"] = _TEST_STORAGE_DIR
os.environ["ENVIRONMENT"] = "test"
# A low bcrypt work factor keeps the suite fast; production enforces 12.
os.environ["PASSWORD_HASH_ROUNDS"] = "4"
os.environ["SECRET_KEY"] = "test-only-signing-key-that-is-long-enough-0123456789"
os.environ["QR_HMAC_SECRET"] = "test-only-qr-secret-that-is-long-enough-9876543210"
# The functional suites sign in many times from a single test client address and deliberately
# attempt failed logins; the dedicated security tests exercise throttling and lockout with
# their own limits. These must be set BEFORE any application module creates the settings object.
os.environ["LOGIN_RATE_LIMIT_PER_MINUTE"] = "100000"
os.environ["REGISTER_RATE_LIMIT_PER_15MIN"] = "100000"
os.environ["LOGIN_IP_MAX_FAILURES"] = "100000"
os.environ["LOGIN_MAX_FAILURES"] = "100000"

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from tests.fixtures import TEST_PASSWORDS  # noqa: E402

os.environ["TRACKER_INITIAL_ADMIN_PASSWORD"] = TEST_PASSWORDS["admin"]


@pytest.fixture(scope="session", autouse=True)
def _isolated_test_database():
    from app.database import Base, engine, setup_db_triggers
    from app.seed import seed_database
    from tests.fixtures import seed_test_accounts, seed_test_fixtures

    Base.metadata.create_all(bind=engine)
    setup_db_triggers(engine)
    seed_database()
    seed_test_fixtures()
    seed_test_accounts()

    yield

    engine.dispose()
    shutil.rmtree(_TEST_ROOT, ignore_errors=True)
