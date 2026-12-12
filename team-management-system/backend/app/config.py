"""Application settings, loaded from environment variables (or a .env file)."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="TMS_", extra="ignore")

    # Core
    app_name: str = "Team Management System"
    environment: str = "development"  # development | production
    database_url: str = "postgresql+psycopg://tms:tms@localhost:5432/tms"
    frontend_url: str = "http://localhost:3000"
    cors_origins: list[str] = ["http://localhost:3000"]

    # Auth
    secret_key: str = "change-me-in-production-please-use-a-long-random-string"
    access_token_minutes: int = 12 * 60
    cookie_name: str = "tms_session"
    cookie_secure: bool = False  # set True behind HTTPS
    login_max_attempts: int = 5
    login_lockout_minutes: int = 15
    bootstrap_admin_username: str = "admin"
    bootstrap_admin_password: str | None = None  # created on first start when set

    # Microsoft Entra ID (optional)
    ms_tenant_id: str | None = None
    ms_client_id: str | None = None
    ms_client_secret: str | None = None
    ms_redirect_uri: str = "http://localhost:3000/api/auth/microsoft/callback"
    ms_auto_provision: bool = False  # create an Employee-role user on first Microsoft login

    # Workload thresholds
    overload_allocation_pct: int = 100
    available_allocation_pct: int = 70
    overload_task_points: int = 12  # weighted open-task points (low=1, medium=2, high=3, critical=4)

    # Backups
    backup_enabled: bool = True
    backup_storage: str = "local"  # local | s3 | azure
    backup_dir: str = "./data/backups"
    backup_keep_daily: int = 7
    backup_keep_weekly: int = 5
    backup_keep_monthly: int = 12
    backup_hour: int = 1  # local server time
    s3_bucket: str | None = None
    s3_prefix: str = "tms-backups/"
    azure_connection_string: str | None = None
    azure_container: str = "tms-backups"

    # AI assistant (Claude). Without a key the assistant uses its built-in rule-based answers.
    anthropic_api_key: str | None = None
    ai_model: str = "claude-opus-5-5"
    ai_effort: str = "medium"


@lru_cache
def get_settings() -> Settings:
    return Settings()
