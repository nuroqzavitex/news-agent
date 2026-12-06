"""Broker (Team 2): asynchronous, pull-based delivery (docs/infra/broker.md, docs/protocol/contract.md §8.2).

Sending a request is `POST /send`, then waiting for the message whose `reply_to` is the request's `message_id`.
That reply arrives in our own mailbox (`GET /receive`), which `app.agent.inbox.BrokerInbox` reads; it hands the
reply over through a Redis list, so the waiting caller can live in any process.

The broker keeps only its own envelope fields, so the rest of contract §3 travels like this:
- `capability` goes into the request payload, as `payload.capability`;
- `trace_id` goes in the `X-Trace-Id` header and comes back next to each pulled message;
- `type=error` is not accepted, so an error is sent as `type=response` with payload `{"error", "message"}`;
- `token` is dropped: the JWT goes in the `Authorization` header, and only over HTTPS.
"""

from __future__ import annotations

import logging
import time
from datetime import UTC, datetime
from typing import Any, get_args

import httpx
from redis.asyncio import Redis

from app.adapters.remote.identity import OAuthIdentity
from app.contracts import AgentCard, Envelope, ErrorCode, new_id
from app.ports import InfraError

log = logging.getLogger(__name__)

ERROR_CODES = set(get_args(ErrorCode))
REPLY_KEY = "broker:reply:"
# A reply that arrives after its caller gave up is kept this long, so a retry of the same request still finds it.
REPLY_TTL_S = 120


class RecipientUnknown(InfraError):
    """The broker answered 404: the recipient is neither registered nor pulling."""


def to_broker(env: Envelope) -> dict[str, Any]:
    payload = dict(env.payload)
    if env.type == "request" and env.capability:
        payload["capability"] = env.capability
    body: dict[str, Any] = {
        "message_id": env.message_id,
        "conversation_id": env.conversation_id,
        "timestamp": datetime.fromtimestamp(env.timestamp, UTC).isoformat(),
        "from": env.from_,
        "to": env.to,
        "type": "response" if env.type == "error" else env.type,
        "payload": payload,
    }
    if env.reply_to:
        body["reply_to"] = env.reply_to
    return body


def from_broker(item: dict[str, Any]) -> Envelope:
    payload = dict(item.get("payload") or {})
    kind = item.get("type") or "request"
    capability = None
    if kind == "request":
        capability = payload.pop("capability", None)
    elif payload.get("error") in ERROR_CODES and set(payload) <= {"error", "message"}:
        kind = "error"
    return Envelope.model_validate({
        "message_id": item.get("message_id"),
        "conversation_id": item.get("conversation_id") or new_id("conv"),
        "trace_id": item.get("trace_id") or new_id("tr"),
        "from": item.get("from"),
        "to": item.get("to"),
        "type": kind,
        "capability": str(capability) if capability else None,
        "reply_to": item.get("reply_to") or None,
        "payload": payload,
        "timestamp": _epoch(item.get("timestamp")),
    })


def _epoch(value: Any) -> float:
    if isinstance(value, str):
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
        except ValueError:
            pass
    return time.time()


class PullBroker:
    def __init__(
        self,
        http: httpx.AsyncClient,
        base_url: str,
        agent_id: str,
        redis: Redis,
        identity: OAuthIdentity | None = None,
        pull_wait_s: int = 20,
    ) -> None:
        self._http = http
        self._base_url = base_url.rstrip("/")
        self.agent_id = agent_id
        self._redis = redis
        self._pull_wait_s = pull_wait_s
        # Never send a JWT over plain HTTP (docs/infra/registry-new.md §5).
        self._identity = identity if self._base_url.startswith("https://") else None
        if identity is not None and self._identity is None:
            log.warning("BROKER_URL is not HTTPS: the broker JWT is not sent; ask Team 2 for the HTTPS address")

    # --- sending ---------------------------------------------------------------------------------------------

    async def send(self, envelope: Envelope, target: AgentCard, timeout_s: float) -> Envelope:
        started = time.monotonic()
        await self.post(envelope)
        remaining = timeout_s - (time.monotonic() - started)
        if remaining > 0:
            # BLPOP blocks a whole connection, so it gets its own timeout on top of the wait.
            item = await self._redis.blpop([REPLY_KEY + envelope.message_id], timeout=max(remaining, 0.1))
            if item is not None:
                return Envelope.model_validate_json(item[1])
        raise InfraError(f"no reply from {target.agent_id} through the broker within {timeout_s:g}s")

    async def post(self, envelope: Envelope) -> None:
        """`POST /send`: the broker stores the message and answers 202. Resending a message_id is harmless."""
        resp = await self._request(
            "POST", "/send", json=to_broker(envelope), headers={"X-Trace-Id": envelope.trace_id}, timeout=10.0
        )
        if resp.status_code == 202:
            return
        if resp.status_code == 404:
            raise RecipientUnknown(f"broker does not know {envelope.to}")
        raise InfraError(f"broker refused {envelope.message_id}: {resp.status_code} {_detail(resp)}")

    # --- receiving -------------------------------------------------------------------------------------------

    async def receive(self, limit: int = 10) -> list[tuple[Envelope | None, dict[str, Any]]]:
        """Long-poll our mailbox. Each item is (envelope, raw); envelope is None when the item is unreadable."""
        resp = await self._request(
            "GET", "/receive", params={"agent_id": self.agent_id, "wait": self._pull_wait_s, "limit": limit},
            timeout=self._pull_wait_s + 10.0,
        )
        if resp.status_code != 200:
            raise InfraError(f"broker receive failed: {resp.status_code} {_detail(resp)}")
        try:
            items = resp.json()
        except ValueError as exc:
            raise InfraError("broker sent an unreadable mailbox") from exc
        out: list[tuple[Envelope | None, dict[str, Any]]] = []
        for raw in items if isinstance(items, list) else []:
            try:
                out.append((from_broker(raw), raw))
            except ValueError:  # pydantic's ValidationError is a ValueError
                out.append((None, raw if isinstance(raw, dict) else {}))
        return out

    async def ack(self, message_id: str, success: bool) -> None:
        """`success` ends delivery; `failed` makes the broker deliver the message again a few seconds later."""
        resp = await self._request(
            "POST", f"/messages/{message_id}/ack",
            json={"agent_id": self.agent_id, "status": "success" if success else "failed"}, timeout=10.0,
        )
        if resp.status_code != 200:
            raise InfraError(f"broker ACK of {message_id} failed: {resp.status_code} {_detail(resp)}")

    async def deliver_reply(self, reply: Envelope) -> None:
        """Hand a pulled reply to the `send` call waiting for it (in this process or another)."""
        assert reply.reply_to
        key = REPLY_KEY + reply.reply_to
        async with self._redis.pipeline(transaction=True) as pipe:
            pipe.rpush(key, reply.model_dump_json(by_alias=True))
            pipe.expire(key, REPLY_TTL_S)
            await pipe.execute()

    async def ping(self) -> bool:
        try:
            resp = await self._http.get(f"{self._base_url}/healthz", timeout=5.0)
        except httpx.HTTPError:
            return False
        return resp.status_code == 200

    # --- transport -------------------------------------------------------------------------------------------

    async def _request(self, method: str, path: str, **kwargs: Any) -> httpx.Response:
        """One HTTP call, with the JWT when there is one; a 401 gets one retry with a fresh token."""
        for attempt in (1, 2):
            headers = dict(kwargs.pop("headers", None) or {})
            if self._identity is not None:
                headers["Authorization"] = "Bearer " + await self._identity.issue_token(self.agent_id)
            try:
                resp = await self._http.request(
                    method, self._base_url + path, headers=headers, follow_redirects=False, **kwargs
                )
            except httpx.HTTPError as exc:
                raise InfraError(f"broker unreachable: {type(exc).__name__}") from exc
            if resp.status_code == 401 and self._identity is not None and attempt == 1:
                self._identity.invalidate()
                kwargs["headers"] = {k: v for k, v in headers.items() if k != "Authorization"}
                continue
            return resp
        raise AssertionError("unreachable")


def _detail(resp: httpx.Response) -> str:
    try:
        return str(resp.json().get("message", ""))[:200]
    except (ValueError, AttributeError):
        return resp.text[:200]
