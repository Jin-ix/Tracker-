"""Security primitives for the Tracker API.

Modules
-------
passwords   Password policy enforcement and bcrypt hashing helpers.
rate_limit  In-process sliding-window rate limiter exposed as FastAPI dependencies.
logging     Append-only security event log (``security_log`` table).
files       Upload validation (size, extension, MIME and magic bytes) and safe names.
ids         Identifier validation shared by path, query and body parameters.
"""
