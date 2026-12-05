"""Identifier validation shared by path, query and body parameters."""
import re

# Every identifier used in a URL path (part UIDs, QR tokens, DC ids, user ids, ...).
# Deliberately excludes spaces, quotes, slashes, control characters and ``..``.
SAFE_ID_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$"
SAFE_ID_RE = re.compile(SAFE_ID_PATTERN)

# UIDs chosen by users: upper-case alphanumerics with ``-``/``_``, 3-50 characters.
UID_RE = re.compile(r"^[A-Z0-9][A-Z0-9_-]{2,49}$")
# Prefixes reserved for system-generated identifiers; a user may not mint these.
RESERVED_UID_PREFIXES = ("QRT-", "REC-", "ALC-", "IN-DC", "OUT-DC", "ATT-", "ALT-", "USR-")

MAX_SEARCH_LENGTH = 100


def is_safe_id(value) -> bool:
    return isinstance(value, str) and bool(SAFE_ID_RE.match(value))


def normalize_uid(uid: str) -> str:
    """Validate and normalise a user-supplied UID. Raises ``ValueError`` when invalid."""
    candidate = (uid or "").strip().upper()
    if not UID_RE.match(candidate):
        raise ValueError("UID must be 3-50 characters using A-Z, 0-9, '-' or '_' and start with a letter or digit.")
    if any(candidate.startswith(prefix) for prefix in RESERVED_UID_PREFIXES):
        raise ValueError("That UID prefix is reserved for system-generated identifiers.")
    return candidate


def escape_like(term: str) -> str:
    """Escape SQL LIKE wildcards so user input is matched literally."""
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def clean_search(term, max_length: int = MAX_SEARCH_LENGTH) -> str:
    """Trim, truncate and LIKE-escape a free-text search term (empty string when blank)."""
    if not term:
        return ""
    return escape_like(str(term).strip()[:max_length])


def safe_filename_part(value, fallback: str = "file") -> str:
    """Reduce an identifier to a header-safe filename fragment (no quotes, CR/LF or slashes)."""
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", str(value or "")).strip("._")
    return cleaned[:80] or fallback
