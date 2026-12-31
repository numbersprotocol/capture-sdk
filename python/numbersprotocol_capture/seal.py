"""
Input checks and response parsing for seal evidence.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

from .errors import NetworkError, ValidationError
from .types import (
    SealAsset,
    SealAssetTree,
    SealC2pa,
    SealCommit,
    SealEvidence,
    SealMatch,
    SealSourceSignature,
)


def check_seal_ref(ref: object) -> str:
    """
    Checks a Nid or SHA-256 before it becomes a single URL path segment.
    Whether a Nid exists is decided by the service, not here.
    """
    if not isinstance(ref, str) or not ref:
        raise ValidationError("ref is required")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,255}", ref):
        raise ValidationError("ref must be a Nid or a SHA-256 hex digest")
    # Nids are never pure hex, so this is a truncated or padded digest.
    if re.fullmatch(r"[0-9a-fA-F]+", ref) and len(ref) != 64:
        raise ValidationError("a SHA-256 ref must have 64 hex characters")
    return ref


def _invalid(path: str) -> NetworkError:
    return NetworkError(f"Invalid seal response: {path}")


def _object(value: object, path: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise _invalid(path)
    return value


def _list(value: object, path: str) -> list[Any]:
    if not isinstance(value, list):
        raise _invalid(path)
    return value


def _str(value: object, path: str) -> str:
    if not isinstance(value, str):
        raise _invalid(path)
    return value


def _bool(value: object, path: str) -> bool:
    if not isinstance(value, bool):
        raise _invalid(path)
    return value


def _int(value: object, path: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        raise _invalid(path)
    return value


def _field[T](
    fields: dict[str, Any], prefix: str, name: str, read: Callable[[object, str], T]
) -> T:
    path = f"{prefix}{name}"
    if name not in fields:
        raise _invalid(path)
    return read(fields[name], path)


def _nullable[T](read: Callable[[object, str], T]) -> Callable[[object, str], T | None]:
    """None is a valid value; a missing field is not."""
    return lambda value, path: None if value is None else read(value, path)


def _to_commit(value: object, index: int) -> SealCommit:
    row, prefix = _object(value, f"commits[{index}]"), f"commits[{index}]."
    return SealCommit(
        chain_id=_field(row, prefix, "chain_id", _nullable(_int)),
        contract=_field(row, prefix, "contract", _nullable(_str)),
        tx=_field(row, prefix, "tx", _nullable(_str)),
        block=_field(row, prefix, "block", _nullable(_int)),
        recorder=_field(row, prefix, "recorder", _nullable(_str)),
        status=_field(row, prefix, "status", _str),
    )


def to_seal_evidence(response: object) -> SealEvidence:
    """
    Converts the API response to SealEvidence.
    An incomplete response is an error, so it can never look like empty evidence.
    """
    body = _object(response, "body")
    match = _field(body, "", "match", _object)
    asset = _field(body, "", "asset", _object)
    tree = _field(body, "", "asset_tree", _nullable(_object))
    c2pa = _field(body, "", "c2pa", _object)
    source = _field(body, "", "source_signature", _object)
    return SealEvidence(
        status=_field(body, "", "status", _str),
        match=SealMatch(
            input=_field(match, "match.", "input", _str),
            role=_field(match, "match.", "role", _str),
        ),
        asset=SealAsset(
            nid=_field(asset, "asset.", "nid", _str),
            sha256=_field(asset, "asset.", "sha256", _str),
            mime=_field(asset, "asset.", "mime", _str),
            url=_field(asset, "asset.", "url", _nullable(_str)),
            public=_field(asset, "asset.", "public", _bool),
        ),
        asset_tree=None
        if tree is None
        else SealAssetTree(
            cid=_field(tree, "asset_tree.", "cid", _str),
            sha256=_field(tree, "asset_tree.", "sha256", _str),
            json=_field(tree, "asset_tree.", "json", _str),
            signature=_field(tree, "asset_tree.", "signature", _str),
        ),
        c2pa=SealC2pa(
            present=_field(c2pa, "c2pa.", "present", _nullable(_bool)),
            cert_sha256=_field(c2pa, "c2pa.", "cert_sha256", _nullable(_str)),
        ),
        source_signature=SealSourceSignature(
            status=_field(source, "source_signature.", "status", _str)
        ),
        commits=[
            _to_commit(row, index) for index, row in enumerate(_field(body, "", "commits", _list))
        ],
        legacy=_field(body, "", "legacy", _bool),
        redacted_fields=[
            _str(name, f"redacted_fields[{index}]")
            for index, name in enumerate(_field(body, "", "redacted_fields", _list))
        ],
    )
