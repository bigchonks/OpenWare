"""Request bodies, read with a limit: the server itself sets none, and a body is held in memory."""

from fastapi import HTTPException, Request


async def read_body(
    request: Request, limit: int, refusal: str = "The request is too large"
) -> bytes:
    """The request's body, refused with 413 once it is longer than `limit` bytes. The length is
    counted as the body arrives, since a chunked body does not say how long it is."""
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > limit:
        raise HTTPException(413, refusal)
    chunks, size = [], 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > limit:
            raise HTTPException(413, refusal)
        chunks.append(chunk)
    return b"".join(chunks)
