import logging
import os
import tempfile
from abc import ABC, abstractmethod
from app.config import settings

logger = logging.getLogger("tracker.storage")


class StorageProvider(ABC):
    @abstractmethod
    def save_file(self, file_bytes: bytes, filename: str, subfolder: str = "") -> str:
        pass

    @abstractmethod
    def get_file_path(self, relative_url: str) -> str:
        pass


class LocalStorage(StorageProvider):
    def __init__(self, base_dir: str):
        requested_dir = os.path.abspath(base_dir)
        try:
            os.makedirs(requested_dir, exist_ok=True)
            self.base_dir = requested_dir
        except OSError as exc:
            # Read-only serverless root (/var/task): fall back to writable temp storage.
            fallback_dir = os.path.join(tempfile.gettempdir(), "tracker_storage_data")
            os.makedirs(fallback_dir, exist_ok=True)
            self.base_dir = os.path.abspath(fallback_dir)
            settings.STORAGE_DIR = self.base_dir
            logger.warning(
                "Storage directory %s is not writable (%s); falling back to %s.",
                requested_dir,
                type(exc).__name__,
                self.base_dir,
            )

    def save_file(self, file_bytes: bytes, filename: str, subfolder: str = "") -> str:
        target_dir = os.path.join(self.base_dir, subfolder)
        os.makedirs(target_dir, exist_ok=True)
        target_path = os.path.join(target_dir, filename)
        with open(target_path, "wb") as f:
            f.write(file_bytes)
        # Return URL path accessible via API
        if subfolder:
            return f"/api/files/{subfolder}/{filename}"
        return f"/api/files/{filename}"

    def get_file_path(self, relative_url: str) -> str:
        # e.g. /api/files/challans/DC-2026-0001.pdf -> base_dir/challans/DC-2026-0001.pdf
        clean_path = relative_url.replace("/api/files/", "").replace("/", os.sep)
        return os.path.join(self.base_dir, clean_path)

# Initialize storage instance (S3 compatible interface)
storage = LocalStorage(settings.STORAGE_DIR)
