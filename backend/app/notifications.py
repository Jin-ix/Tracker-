import html
import smtplib
import logging
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from app.config import settings

logger = logging.getLogger("notifications")

class Notifier:
    @staticmethod
    def send_email(subject: str, body: str, recipient: str = None) -> bool:
        if not settings.SMTP_HOST or settings.SMTP_HOST == "localhost":
            logger.info(f"[Email Stub] To: {recipient or 'Admin'} | Subject: {subject} | Body: {body}")
            return True
        try:
            msg = MIMEMultipart()
            msg["From"] = settings.NOTIFICATION_FROM
            msg["To"] = recipient or settings.NOTIFICATION_FROM
            msg["Subject"] = subject
            msg.attach(MIMEText(body, "html"))
            
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=5) as server:
                if settings.SMTP_USER and settings.SMTP_PASSWORD:
                    server.starttls()
                    server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
                server.send_message(msg)
            return True
        except Exception as e:
            logger.error(f"Failed to send email alert: {e}")
            return False

    @staticmethod
    def send_telegram(message: str) -> bool:
        """Telegram webhook stub"""
        logger.info(f"[Telegram Stub] Msg: {message}")
        return True

    @staticmethod
    def send_whatsapp(message: str, phone: str = None) -> bool:
        """WhatsApp API stub"""
        logger.info(f"[WhatsApp Stub] Phone: {phone} | Msg: {message}")
        return True

    @classmethod
    def dispatch_alert(cls, alert_type: str, message: str, severity: str = "warning"):
        subject = f"[{severity.upper()}] Part Tracking Alert: {alert_type}"
        # Messages can contain text read from scanned labels; escape it before it reaches HTML.
        safe_type = html.escape(str(alert_type))
        safe_message = html.escape(str(message))
        cls.send_email(subject=subject, body=f"<p><strong>Alert:</strong> {safe_type}</p><p>{safe_message}</p>")
        cls.send_telegram(f"{severity.upper()}: {alert_type} - {message}")
        cls.send_whatsapp(f"{severity.upper()}: {alert_type} - {message}")
