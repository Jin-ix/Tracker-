import os
from pydantic_settings import BaseSettings
from typing import Optional

class Settings(BaseSettings):
    APP_NAME: str = "Mechanical Parts Tracking System"
    ENVIRONMENT: str = "development"
    SECRET_KEY: str = "mechanical_tracking_secret_key_change_in_production_jwt_2026"
    QR_HMAC_SECRET: str = "super_secret_hmac_key_for_qr_signing_8_chars_2026"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    SUPABASE_URL: str = os.getenv("SUPABASE_URL", "")
    SUPABASE_KEY: str = os.getenv("SUPABASE_KEY", "")
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./tracker.db")
    STORAGE_TYPE: str = "local"
    STORAGE_DIR: str = os.getenv("STORAGE_DIR", "./storage_data")
    
    # SMTP & Notifications
    SMTP_HOST: str = "localhost"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    NOTIFICATION_FROM: str = "no-reply@tracker.internal"
    TELEGRAM_BOT_TOKEN: Optional[str] = None
    TELEGRAM_CHAT_ID: Optional[str] = None
    WHATSAPP_API_URL: Optional[str] = None

    class Config:
        env_file = (
            os.path.join(os.path.dirname(__file__), "..", ".env"),
            os.path.join(os.path.dirname(__file__), "..", "..", ".env"),
            ".env"
        )
        extra = "allow"

settings = Settings()
