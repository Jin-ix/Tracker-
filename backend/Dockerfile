# Production image for the FastAPI backend.
FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

# Dependencies first (better layer caching); pinned in requirements.txt
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# The application never needs to run as root.
RUN useradd --create-home --shell /usr/sbin/nologin tracker \
    && mkdir -p /app/storage_data \
    && chown -R tracker:tracker /app
USER tracker

EXPOSE 8001

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]
