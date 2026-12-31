"""get_seal against a local HTTP server, using the fixtures shared with the TypeScript SDK."""

import copy
import dataclasses
import json
import threading
from collections.abc import Callable, Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import httpx
import pytest

from numbersprotocol_capture import (
    AuthenticationError,
    Capture,
    NetworkError,
    NotFoundError,
    PermissionError,
    SealC2pa,
    SealEvidence,
    ValidationError,
)

FIXTURES = json.loads(
    (Path(__file__).parents[2] / "fixtures" / "seal-evidence.json").read_text("utf-8")
)
CASES = FIXTURES["cases"]
OWNER = "synthetic-owner-token"


class Service:
    """Records requests and answers from the fixtures, or with a fixed reply."""

    def __init__(self) -> None:
        self.requests: list[tuple[str, str, str | None, bytes]] = []
        self.reply: tuple[int, Any] | None = None
        self.silent = threading.Event()
        self.hang = False
        service = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                token = self.headers["Authorization"]
                body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
                service.requests.append((self.command, self.path, token, body))
                if service.hang:
                    service.silent.wait(5)
                    return
                status, value = service.reply or service.find(self.path, token)
                data = value if isinstance(value, bytes) else json.dumps(value).encode()
                self.send_response(status)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            do_POST = do_PATCH = do_PUT = do_DELETE = do_GET

            def log_message(self, *args: object) -> None:
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.base_url = f"http://127.0.0.1:{self.server.server_port}/api/v3"
        threading.Thread(target=self.server.serve_forever, args=(0.01,), daemon=True).start()

    @staticmethod
    def find(path: str, token: str | None) -> tuple[int, Any]:
        for case in CASES:
            if path == f"/api/v3/seals/{case['ref']}/":
                if not case["owner_only"] or token == f"token {OWNER}":
                    return 200, case["body"]
        return 404, FIXTURES["not_found"]

    def close(self) -> None:
        self.silent.set()
        self.server.shutdown()
        self.server.server_close()


@pytest.fixture
def service() -> Iterator[Service]:
    service = Service()
    yield service
    service.close()


@pytest.fixture
def client(service: Service) -> Iterator[Callable[..., Capture]]:
    opened: list[Capture] = []

    def make(token: str = OWNER) -> Capture:
        opened.append(Capture(token=token, base_url=service.base_url))
        return opened[-1]

    yield make
    for capture in opened:
        capture.close()


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["name"])
def test_every_field_is_returned_unchanged(service, client, case) -> None:
    seal = client().get_seal(case["ref"])
    assert isinstance(seal, SealEvidence)
    assert dataclasses.asdict(seal) == case["body"]
    assert service.requests == [("GET", f"/api/v3/seals/{case['ref']}/", f"token {OWNER}", b"")]


def test_a_private_asset_of_someone_else_is_not_found(client) -> None:
    ref = next(case["ref"] for case in CASES if case["owner_only"])
    with pytest.raises(NotFoundError):
        client("synthetic-other-token").get_seal(ref)


@pytest.mark.parametrize("ref", FIXTURES["valid_refs"])
def test_a_valid_ref_is_one_path_segment(service, client, ref) -> None:
    service.reply = (200, CASES[0]["body"])
    client().get_seal(ref)
    assert [request[1] for request in service.requests] == [f"/api/v3/seals/{ref}/"]


@pytest.mark.parametrize("ref", [*FIXTURES["invalid_refs"], None, 1, ["a"], {}, b"a"])
def test_an_invalid_ref_is_rejected_without_a_request(service, client, ref) -> None:
    with pytest.raises(ValidationError):
        client().get_seal(ref)
    assert service.requests == []


@pytest.mark.parametrize(
    ("status", "error"),
    [
        (401, AuthenticationError),
        (403, PermissionError),
        (404, NotFoundError),
        (500, NetworkError),
        (503, NetworkError),
    ],
)
def test_http_errors_keep_the_sdk_error(service, client, status, error) -> None:
    service.reply = (status, FIXTURES["unavailable"])
    with pytest.raises(error) as caught:
        client().get_seal("bafkrei-x")
    assert caught.value.status_code == status


def test_the_status_is_kept_when_an_error_body_is_not_json(service, client) -> None:
    service.reply = (503, b"<html>")
    with pytest.raises(NetworkError) as caught:
        client().get_seal("bafkrei-x")
    assert caught.value.status_code == 503


@pytest.mark.parametrize("data", [b"", b"<html></html>", b'{"status": "sealed"', b"\xff\xfe{"])
def test_a_success_that_is_not_json_is_an_error(service, client, data) -> None:
    service.reply = (200, data)
    with pytest.raises(NetworkError, match="^Invalid seal response: not JSON$"):
        client().get_seal("bafkrei-x")


@pytest.mark.parametrize("value", [None, [], {}, "sealed", FIXTURES["not_found"]])
def test_json_that_is_not_seal_evidence_is_an_error(service, client, value) -> None:
    service.reply = (200, value)
    with pytest.raises(NetworkError):
        client().get_seal("bafkrei-x")


def _paths(value: Any, path: tuple[Any, ...] = ()) -> Iterator[tuple[Any, ...]]:
    if path:
        yield path
    if isinstance(value, dict | list):
        for key, item in value.items() if isinstance(value, dict) else enumerate(value):
            yield from _paths(item, (*path, key))


def test_any_missing_or_mistyped_field_is_an_error(service, client) -> None:
    capture, body = client(), CASES[0]["body"]
    paths = list(_paths(body))
    assert len(paths) > 35
    for path in paths:
        for change in ("missing", "object", "boolean"):
            changed = parent = copy.deepcopy(body)
            for key in path[:-1]:
                parent = parent[key]
            if change == "object":
                parent[path[-1]] = {"unexpected": True}
            elif change == "boolean":
                if isinstance(parent[path[-1]], bool):
                    continue
                parent[path[-1]] = True
            elif isinstance(parent, list):
                continue
            else:
                del parent[path[-1]]
            service.reply = (200, changed)
            with pytest.raises(NetworkError):
                capture.get_seal("bafkrei-x")
                pytest.fail(f"accepted {path} {change}")


@pytest.mark.parametrize("present", [True, False, None])
def test_c2pa_present_is_kept_as_reported(service, client, present) -> None:
    c2pa = {"present": present, "cert_sha256": None}
    service.reply = (200, {**CASES[0]["body"], "c2pa": c2pa})
    assert client().get_seal("bafkrei-x").c2pa == SealC2pa(present=present, cert_sha256=None)


@pytest.mark.parametrize(
    "c2pa", [{}, {"present": "false"}, {"present": ""}, {"present": 0}, {"present": []}]
)
def test_a_missing_or_mistyped_c2pa_present_is_an_error(service, client, c2pa) -> None:
    service.reply = (200, {**CASES[0]["body"], "c2pa": {"cert_sha256": None, **c2pa}})
    with pytest.raises(NetworkError, match=r"^Invalid seal response: c2pa\.present$"):
        client().get_seal("bafkrei-x")


def test_a_timeout_is_a_network_error(service, client) -> None:
    service.hang = True
    capture = client()
    assert capture._client.timeout == httpx.Timeout(30.0)
    capture._client.timeout = httpx.Timeout(0.2)
    with pytest.raises(NetworkError) as caught:
        capture.get_seal("bafkrei-x")
    assert caught.value.status_code == 0
    assert isinstance(caught.value.__cause__, httpx.TimeoutException)
