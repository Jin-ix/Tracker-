"""Password policy enforcement and bcrypt hashing helpers.

Hashing keeps the application's existing algorithm (bcrypt), configured at cost 12.
Passwords are never logged, and no function in this module returns or stores plaintext.
"""
import re
import threading
import unicodedata

import bcrypt

from app.config import settings

MIN_LENGTH = 10
MAX_LENGTH = 64
# bcrypt only uses the first 72 bytes of a password; longer inputs are rejected outright
# rather than silently truncated.
MAX_BYTES = 72

# Well-known weak passwords plus every password this application ever shipped as a default.
# A login made with one of these is allowed (so nobody is locked out) but the account is
# flagged so the user must choose a new password before doing anything else.
COMMON_PASSWORDS = frozenset(
    p
    for p in (
        "123456", "12345678", "123456789", "1234567890", "12345", "1234", "1234567", "123123",
        "111111", "000000", "123321", "654321", "666666", "6666666666", "7777777", "123qwe",
        "1q2w3e4r", "1qaz2wsx", "qa5z2wsx", "qazwsx", "qwe123", "asdfgh", "asdzxc", "abcdef",
        "abc123", "a1b2c3d4", "aaaaaa", "aaaaaaaa", "password", "password1", "password123",
        "password!", "passw0rd", "p@ssw0rd", "p@ssword", "passwort", "pass123", "pass1234",
        "passwd", "pw1234", "pwd1234", "changeme", "changeme1", "default", "secret", "secrets",
        "letmein", "letmein1", "welcome", "welcome1", "welcome123", "guest", "visitor",
        "admin", "admin123", "admin@123", "admin1234", "adminadmin", "administrator",
        "root", "root123", "toor", "superuser", "superadmin", "user", "user123", "test",
        "test123", "testing", "temp", "temp123", "temp1234", "qwerty", "qwerty123", "qwertyuiop",
        "qwerty1", "qwertz", "azerty", "azerty123", "iloveyou", "iloveyou1", "loveme",
        "sunshine", "princess", "princess1", "monkey", "monkey123", "dragon", "dragon123",
        "master", "master123", "masterful", "batman", "superman", "spiderman", "freedom",
        "whatever", "whatever1", "access", "access123", "shadow", "shadow1", "michael",
        "jennifer", "jordan", "harley", "hunter", "ranger", "buster", "thomas", "charlie",
        "robert", "daniel", "andrew", "joshua", "nicole", "jessica", "ashley", "amanda",
        "hannah", "maggie", "mercedes", "camaro", "corvette", "mustang", "ferrari", "porsche",
        "jaguar", "honda", "toyota", "nissan", "suzuki", "yamaha", "cheese", "coffee",
        "banana", "apple", "mango", "cherry", "pepper", "salt", "sugar", "ginger", "garlic",
        "onion", "potato", "tomato", "summer", "winter", "spring", "autumn", "january",
        "february", "march", "april", "august", "september", "october", "november", "december",
        "liverpool", "arsenal", "chelsea", "manchester", "united", "barcelona", "madrid",
        "matrix", "silver", "purple", "orange", "yellow", "black", "brown", "rainbow",
        "hello", "hello123", "helloworld", "hottie", "ninja", "navy", "army", "airforce",
        "football", "baseball", "basketball", "soccer", "hockey", "cricket", "tennis",
        "charles", "jackson", "george", "william", "richard", "james", "john", "robert1",
        "killer", "snake", "eclipse", "starstar", "trustno1", "google", "internet",
        "viewer@123", "tracker", "tracker123", "tracker@123", "operator", "operator123",
        "staff123", "viewer123", "viewer", "mechanical", "mechanical123", "precision",
        "5678", "56785678", "12341234", "1234512345",
    )
)


class PasswordPolicyError(ValueError):
    """Raised when a new password does not satisfy the policy. Never includes the password."""

    def __init__(self, violations):
        self.violations = list(violations)
        super().__init__("; ".join(self.violations))


def is_common_password(password: str) -> bool:
    """True for well-known or previously default passwords.

    Matching is case-insensitive and also considers the alphabetic core of the password, so
    variants such as ``Password1!`` or ``p@ssword`` are recognised as well.
    """
    if not isinstance(password, str):
        return False
    lowered = password.strip().lower()
    if lowered in COMMON_PASSWORDS:
        return True
    core = re.sub(r"[^a-z]", "", lowered)
    return len(core) >= 4 and core in COMMON_PASSWORDS


def password_violations(password, username: str = "", display_name: str = "") -> list:
    """Return a list of human-readable policy violations for a candidate password (empty = valid)."""
    if not isinstance(password, str) or not password:
        return ["A password is required."]
    violations = []
    if len(password) < MIN_LENGTH:
        violations.append(f"be at least {MIN_LENGTH} characters long")
    if len(password) > MAX_LENGTH:
        violations.append(f"be at most {MAX_LENGTH} characters long")
    try:
        byte_length = len(password.encode("utf-8"))
    except UnicodeEncodeError:
        return ["contain only valid Unicode characters"]
    if byte_length > MAX_BYTES:
        violations.append(f"be at most {MAX_BYTES} bytes (multi-byte characters count as more than one)")
    if any(unicodedata.category(ch) == "Cc" for ch in password):
        violations.append("not contain control characters")
    if any(ch.isspace() for ch in password):
        violations.append("not contain spaces or other whitespace")
    classes = (
        any(ch.islower() for ch in password),
        any(ch.isupper() for ch in password),
        any(ch.isdigit() for ch in password),
        any(not ch.isalnum() and not ch.isspace() for ch in password),
    )
    if sum(1 for present in classes if present) < 3:
        violations.append("include at least three of: uppercase letter, lowercase letter, digit, symbol")
    lowered = password.lower()
    for token in (username, display_name):
        if token and len(token.strip()) >= 3 and token.strip().lower() in lowered:
            violations.append("not contain the account username or name")
            break
    if is_common_password(password):
        violations.append("not be a commonly used or previously default password")
    return violations


def validate_password(password, username: str = "", display_name: str = "") -> None:
    """Raise :class:`PasswordPolicyError` when ``password`` fails the policy."""
    violations = password_violations(password, username=username, display_name=display_name)
    if violations:
        raise PasswordPolicyError(violations)


def _rounds() -> int:
    try:
        return max(4, int(settings.PASSWORD_HASH_ROUNDS))
    except (TypeError, ValueError):
        return 12


def hash_password(password: str) -> str:
    pw = password.encode("utf-8")
    if len(pw) > MAX_BYTES:
        raise PasswordPolicyError([f"be at most {MAX_BYTES} bytes"])
    return bcrypt.hashpw(pw, bcrypt.gensalt(rounds=_rounds())).decode("ascii")


def verify_password(plain_password: str, hashed_password) -> bool:
    """Constant-work comparison that never raises; ``False`` for malformed input or hashes."""
    try:
        if not isinstance(plain_password, str) or not isinstance(hashed_password, str):
            return False
        pw = plain_password.encode("utf-8")
        if len(pw) > MAX_BYTES or not hashed_password.startswith("$2"):
            return False
        return bcrypt.checkpw(pw, hashed_password.encode("ascii"))
    except (ValueError, TypeError, UnicodeEncodeError):
        return False


def needs_rehash(hashed_password) -> bool:
    """True when a stored hash uses a weaker work factor than currently configured."""
    try:
        if not isinstance(hashed_password, str) or not hashed_password.startswith("$2"):
            return True
        return int(hashed_password.split("$")[2]) < _rounds()
    except (ValueError, IndexError):
        return True


_dummy_lock = threading.Lock()
_dummy_hash = None


def burn_fake_verify() -> None:
    """Spend the same work as a real password verification.

    Called when the username does not exist so that response timing does not reveal which
    usernames are registered.
    """
    global _dummy_hash
    try:
        if _dummy_hash is None:
            with _dummy_lock:
                if _dummy_hash is None:
                    _dummy_hash = bcrypt.hashpw(b"timing-equaliser-not-a-real-password", bcrypt.gensalt(rounds=_rounds())).decode("ascii")
        bcrypt.checkpw(b"timing-equaliser-not-a-real-password", _dummy_hash.encode("ascii"))
    except (ValueError, TypeError):
        # Never let the timing equaliser break a request; it is a hardening measure only.
        return
