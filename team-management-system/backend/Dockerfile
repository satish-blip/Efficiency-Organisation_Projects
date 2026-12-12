FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

COPY requirements.txt requirements-cloud.txt ./
# Set INSTALL_CLOUD_STORAGE=true to include the S3 / Azure Blob clients for off-server backups.
ARG INSTALL_CLOUD_STORAGE=false
RUN pip install -r requirements.txt && if [ "$INSTALL_CLOUD_STORAGE" = "true" ]; then pip install -r requirements-cloud.txt; fi

COPY alembic.ini .
COPY alembic ./alembic
COPY app ./app
COPY docker-entrypoint.sh .

RUN useradd --create-home --uid 1000 tms && mkdir -p /app/data/backups && chown -R tms /app/data && chmod +x docker-entrypoint.sh
USER tms

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD python -c "import urllib.request,sys; urllib.request.urlopen('http://localhost:8000/api/health')" || exit 1
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2", "--proxy-headers"]
