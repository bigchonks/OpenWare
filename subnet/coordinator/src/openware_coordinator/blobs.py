"""Where encrypted submission blobs are kept: an S3-compatible bucket, or a directory for development."""

import io
from pathlib import Path
from typing import Protocol

from minio import Minio
from minio.error import S3Error


class BlobStore(Protocol):
    def put(self, sha256: str, data: bytes) -> None: ...
    def get(self, sha256: str) -> bytes | None: ...
    def delete(self, sha256: str) -> None: ...


class DirectoryBlobs:
    def __init__(self, root: Path) -> None:
        self.root = root
        root.mkdir(parents=True, exist_ok=True)

    def _path(self, sha256: str) -> Path:
        return self.root / sha256[:2] / sha256

    def put(self, sha256: str, data: bytes) -> None:
        path = self._path(sha256)
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(data)

    def get(self, sha256: str) -> bytes | None:
        path = self._path(sha256)
        return path.read_bytes() if path.is_file() else None

    def delete(self, sha256: str) -> None:
        self._path(sha256).unlink(missing_ok=True)


class S3Blobs:
    def __init__(
        self,
        endpoint: str,
        bucket: str,
        access: str,
        secret: str,
        secure: bool,
        region: str | None = None,
    ) -> None:
        self.client = Minio(
            endpoint, access_key=access, secret_key=secret, secure=secure, region=region
        )
        self.bucket = bucket
        if not self.client.bucket_exists(bucket_name=bucket):
            self.client.make_bucket(bucket_name=bucket)

    def put(self, sha256: str, data: bytes) -> None:
        self.client.put_object(
            bucket_name=self.bucket,
            object_name=f"blobs/{sha256}",
            data=io.BytesIO(data),
            length=len(data),
        )

    def get(self, sha256: str) -> bytes | None:
        try:
            response = self.client.get_object(
                bucket_name=self.bucket, object_name=f"blobs/{sha256}"
            )
        except S3Error as error:
            if error.code == "NoSuchKey":
                return None
            raise
        try:
            return response.read()
        finally:
            response.close()
            response.release_conn()

    def delete(self, sha256: str) -> None:
        self.client.remove_object(bucket_name=self.bucket, object_name=f"blobs/{sha256}")
