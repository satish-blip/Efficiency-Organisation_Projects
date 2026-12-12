"""Storage abstraction for backups and exports: local disk by default, S3 or Azure Blob optional."""
from __future__ import annotations

import os
import re
from abc import ABC, abstractmethod
from pathlib import Path

from app.config import get_settings

_SAFE = re.compile(r"^[A-Za-z0-9._-]+$")


def _check(name: str) -> str:
    if not _SAFE.match(name):
        raise ValueError("Invalid file name")
    return name


class Storage(ABC):
    kind: str

    @abstractmethod
    def save(self, name: str, data: bytes) -> None: ...

    @abstractmethod
    def load(self, name: str) -> bytes: ...

    @abstractmethod
    def delete(self, name: str) -> None: ...

    @abstractmethod
    def exists(self, name: str) -> bool: ...


class LocalStorage(Storage):
    kind = "local"

    def __init__(self, root: str):
        self.root = Path(root).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def _path(self, name: str) -> Path:
        return self.root / _check(name)

    def save(self, name: str, data: bytes) -> None:
        tmp = self._path(name).with_suffix(".tmp")
        tmp.write_bytes(data)
        os.replace(tmp, self._path(name))  # atomic

    def load(self, name: str) -> bytes:
        return self._path(name).read_bytes()

    def delete(self, name: str) -> None:
        self._path(name).unlink(missing_ok=True)

    def exists(self, name: str) -> bool:
        return self._path(name).exists()


class S3Storage(Storage):  # pragma: no cover - requires AWS
    kind = "s3"

    def __init__(self, bucket: str, prefix: str):
        import boto3  # optional dependency
        self.s3, self.bucket, self.prefix = boto3.client("s3"), bucket, prefix

    def save(self, name, data):
        self.s3.put_object(Bucket=self.bucket, Key=self.prefix + _check(name), Body=data,
                           ServerSideEncryption="AES256")

    def load(self, name):
        return self.s3.get_object(Bucket=self.bucket, Key=self.prefix + _check(name))["Body"].read()

    def delete(self, name):
        self.s3.delete_object(Bucket=self.bucket, Key=self.prefix + _check(name))

    def exists(self, name):
        try:
            self.s3.head_object(Bucket=self.bucket, Key=self.prefix + _check(name))
            return True
        except Exception:
            return False


class AzureBlobStorage(Storage):  # pragma: no cover - requires Azure
    kind = "azure"

    def __init__(self, conn: str, container: str):
        from azure.storage.blob import BlobServiceClient  # optional dependency
        self.c = BlobServiceClient.from_connection_string(conn).get_container_client(container)

    def save(self, name, data):
        self.c.upload_blob(_check(name), data, overwrite=True)

    def load(self, name):
        return self.c.download_blob(_check(name)).readall()

    def delete(self, name):
        self.c.delete_blob(_check(name))

    def exists(self, name):
        return self.c.get_blob_client(_check(name)).exists()


def get_storage() -> Storage:
    s = get_settings()
    if s.backup_storage == "s3" and s.s3_bucket:
        return S3Storage(s.s3_bucket, s.s3_prefix)
    if s.backup_storage == "azure" and s.azure_connection_string:
        return AzureBlobStorage(s.azure_connection_string, s.azure_container)
    return LocalStorage(s.backup_dir)
