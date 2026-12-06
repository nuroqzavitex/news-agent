"""Remote adapters for Teams 1–3, against in-memory stand-ins of their HTTP APIs."""

from __future__ import annotations

import asyncio
import base64
import json
from collections import defaultdict
from typing import Any
from urllib.parse import parse_qs

import httpx
import pytest
from pydantic import BaseModel

from app.adapters.local.tracer import LogTracer
from app.adapters.remote.broker import PullBroker, from_broker, to_broker
from app.adapters.remote.identity import OAuthIdentity
from app.adapters.remote.registry import HttpRegistry
from app.agent.capabilities import CapabilityRegistry
from app.agent.dedup import Dedup
from app.agent.handler import MessageHandler
from app.agent.inbox import BrokerInbox
from app.contracts import AgentCard, Envelope
from app.ports import InfraError
from app.services.tracing import TraceRecorder
from tests.conftest import MemoryMessageLog, MemoryTraceSink

ME = "team_10_news"
PEER = "team_08_text"


# --- wire format -----------------------------------------------------------------------------------------------


def test_request_carries_capability_in_payload_and_iso_timestamp():
    env = Envelope(from_=ME, to=PEER, capability="echo_text", payload={"text": "chào"}, token="secret")
    wire = to_broker(env)
    assert wire["payload"] == {"text": "chào", "capability": "echo_text"}
    assert "token" not in wire and "capability" not in wire and "trace_id" not in wire
    assert wire["timestamp"].endswith("+00:00")

    back = from_broker({**wire, "trace_id": env.trace_id})
    assert back.capability == "echo_text" and back.payload == {"text": "chào"}
    assert back.trace_id == env.trace_id and abs(back.timestamp - env.timestamp) < 1e-3


def test_error_reply_travels_as_response_and_comes_back_as_error():
    request = Envelope(from_=PEER, to=ME, capability="news_search", payload={})
    error = request.error_reply(sender=ME, code="bad_request", message="thiếu query")
    wire = to_broker(error)
    assert wire["type"] == "response" and wire["reply_to"] == request.message_id

    back = from_broker(wire)
    assert back.type == "error" and back.payload["error"] == "bad_request"


def test_a_normal_response_is_not_mistaken_for_an_error():
    back = from_broker({"message_id": "m1", "from": PEER, "to": ME, "type": "response", "reply_to": "m0",
                        "timestamp": "2026-12-01T14:30:00Z", "payload": {"error": "none", "rows": []}})
    assert back.type == "response"


# --- identity --------------------------------------------------------------------------------------------------


async def test_identity_caches_the_token_and_refreshes_before_expiry(monkeypatch):
    calls: list[httpx.Request] = []

    def token_endpoint(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200, json={"access_token": f"jwt-{len(calls)}", "token_type": "Bearer",
                                         "expires_in": 300})

    now = [1000.0]
    monkeypatch.setattr("app.adapters.remote.identity.time.monotonic", lambda: now[0])
    async with httpx.AsyncClient(transport=httpx.MockTransport(token_endpoint)) as http:
        identity = OAuthIdentity(http, "https://identity.test", ME, "s3cret")
        assert await identity.issue_token(ME) == "jwt-1"
        now[0] += 260
        assert await identity.issue_token(ME) == "jwt-1"
        now[0] += 15  # 275 s: within 30 s of expiry
        assert await identity.issue_token(ME) == "jwt-2"

    form = parse_qs(calls[0].content.decode())
    assert form == {"grant_type": ["client_credentials"], "resource": ["urn:mi4304:staging:broker"],
                    "scope": ["broker:send broker:receive broker:ack"]}
    assert calls[0].headers["Authorization"] == "Basic " + base64.b64encode(f"{ME}:s3cret".encode()).decode()


async def test_identity_errors_name_the_oauth_error_not_the_secret():
    transport = httpx.MockTransport(lambda r: httpx.Response(401, json={"error": "invalid_client"}))
    async with httpx.AsyncClient(transport=transport) as http:
        identity = OAuthIdentity(http, "https://identity.test", ME, "s3cret")
        with pytest.raises(InfraError, match="invalid_client") as info:
            await identity.issue_token(ME)
    assert "s3cret" not in str(info.value)


# --- registry --------------------------------------------------------------------------------------------------


def _view(agent_id: str, status: str, capabilities: list[str]) -> dict[str, Any]:
    return {"agent_id": agent_id, "name": agent_id, "domain": "text", "description": "", "version": "1.0",
            "capabilities": capabilities, "endpoint": "https://pull.invalid/", "status": status,
            "registered_at": "2026-12-01T00:00:00Z", "updated_at": "2026-12-01T00:00:00Z",
            "last_heartbeat": "2026-12-01T00:00:00Z", "lease_expires_at": "2026-12-01T00:00:30Z"}


async def test_registry_maps_team1_cards_and_skips_unreachable_agents():
    seen: list[httpx.URL] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url)
        return httpx.Response(200, json=[
            _view("team_08_text", "ONLINE", ["echo_text"]),
            _view("broker_thu", "SUSPECT", ["echo_text"]),
            _view("team_09_old", "UNREACHABLE", ["echo_text"]),
        ])

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
        cards = await HttpRegistry(http, "https://registry.test/").find_by_capability("echo_text")

    assert seen[0].path == "/v1/agents" and seen[0].params["capability"] == "echo_text"
    assert [(c.agent_id, c.group_id, c.status) for c in cards] == [
        ("team_08_text", "team_08", "online"), ("broker_thu", "broker_thu", "degraded"),
    ]


async def test_registry_errors_become_infra_errors():
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(502))) as http:
        with pytest.raises(InfraError):
            await HttpRegistry(http, "https://registry.test").list_agents()


# --- broker ----------------------------------------------------------------------------------------------------


class FakeBroker:
    """The parts of Team 2's broker that agents use: /send, /receive, /messages/{id}/ack."""

    def __init__(self, known: set[str]) -> None:
        self.known = known
        self.mailboxes: dict[str, list[dict[str, Any]]] = defaultdict(list)
        self.acks: list[tuple[str, str]] = []
        self.auth: list[str | None] = []

    async def __call__(self, request: httpx.Request) -> httpx.Response:
        self.auth.append(request.headers.get("Authorization"))
        if request.url.path == "/send":
            body = json.loads(request.content)
            if body["type"] not in ("request", "response", "final"):
                return httpx.Response(400, json={"code": 400, "message": "type must be request, response, or final"})
            if body["to"] not in self.known:
                return httpx.Response(404, json={"code": 404, "message": "recipient is not registered"})
            self.mailboxes[body["to"]].append({**body, "trace_id": request.headers.get("X-Trace-Id", "")})
            return httpx.Response(202, json={"status": "Accepted"})
        if request.url.path == "/receive":
            box = self.mailboxes[request.url.params["agent_id"]]
            if not box:
                await asyncio.sleep(0.01)
            items, box[:] = box[:], []
            return httpx.Response(200, json=items)
        if request.url.path.endswith("/ack"):
            self.acks.append((request.url.path.split("/")[2], json.loads(request.content)["status"]))
            return httpx.Response(200, json={})
        return httpx.Response(404)


class EchoPayload(BaseModel):
    text: str


def _handler(agent_id: str, redis) -> MessageHandler:
    caps = CapabilityRegistry()

    @caps.register("echo", EchoPayload)
    async def echo(p: EchoPayload, ctx):
        return {"echo": p.text, "by": agent_id}

    return MessageHandler(
        agent_id=agent_id, identity=None,  # type: ignore[arg-type] — broker messages skip token checks
        dedup=Dedup(redis, poll_interval_s=0.01), capabilities=caps, message_log=MemoryMessageLog(),
        tracer=TraceRecorder(agent_id, LogTracer(), MemoryTraceSink()), capability_timeout_s=1.0,
    )


def _card(agent_id: str) -> AgentCard:
    return AgentCard(agent_id=agent_id, group_id="team_08", domain="text", capabilities=["echo"],
                     endpoint="https://pull.invalid")


async def test_request_and_reply_round_trip_through_the_broker(redis):
    fake = FakeBroker({ME, PEER})
    async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as http:
        mine = PullBroker(http, "http://broker.test", ME, redis, pull_wait_s=0)
        theirs = PullBroker(http, "http://broker.test", PEER, redis, pull_wait_s=0)
        inboxes = [asyncio.create_task(BrokerInbox(b, _handler(b.agent_id, redis)).run()) for b in (mine, theirs)]
        try:
            request = Envelope(from_=ME, to=PEER, capability="echo", payload={"text": "xin chào"})
            reply = await mine.send(request, _card(PEER), timeout_s=3)
            bad = Envelope(from_=ME, to=PEER, capability="nope", payload={})
            refused = await mine.send(bad, _card(PEER), timeout_s=3)
        finally:
            for task in inboxes:
                task.cancel()
            await asyncio.gather(*inboxes, return_exceptions=True)

    assert reply.type == "response" and reply.reply_to == request.message_id
    assert reply.payload == {"echo": "xin chào", "by": PEER}
    assert reply.trace_id == request.trace_id and reply.conversation_id == request.conversation_id
    assert refused.type == "error" and refused.payload["error"] == "bad_request"
    # Every pulled message is ACKed: both requests at PEER, both replies at ME.
    assert sorted(status for _, status in fake.acks) == ["success"] * 4
    assert set(fake.auth) == {None}  # plain HTTP: no JWT on the wire


async def test_send_gives_up_when_no_reply_comes(redis):
    fake = FakeBroker({ME, PEER})
    async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as http:
        mine = PullBroker(http, "http://broker.test", ME, redis)
        with pytest.raises(InfraError, match="no reply"):
            await mine.send(Envelope(from_=ME, to=PEER, capability="echo", payload={}), _card(PEER), timeout_s=0.2)


async def test_unknown_recipient_is_reported(redis):
    async with httpx.AsyncClient(transport=httpx.MockTransport(FakeBroker({ME}))) as http:
        mine = PullBroker(http, "http://broker.test", ME, redis)
        with pytest.raises(InfraError, match="does not know"):
            await mine.post(Envelope(from_=ME, to="team_99_ghost", payload={}))


async def test_jwt_goes_only_to_an_https_broker_and_is_renewed_after_401(redis):
    tokens = iter(["jwt-old", "jwt-new"])

    async def server(request: httpx.Request) -> httpx.Response:
        if request.url.host == "identity.test":
            return httpx.Response(200, json={"access_token": next(tokens), "expires_in": 300})
        if request.headers.get("Authorization") == "Bearer jwt-old":
            return httpx.Response(401, json={"code": 401, "message": "token expired"})
        sent.append(request.headers.get("Authorization"))
        return httpx.Response(202, json={})

    sent: list[str | None] = []
    async with httpx.AsyncClient(transport=httpx.MockTransport(server)) as http:
        identity = OAuthIdentity(http, "https://identity.test", ME, "s3cret")
        await PullBroker(http, "https://broker.test", ME, redis, identity=identity).post(
            Envelope(from_=ME, to=PEER, payload={}))
        await PullBroker(http, "http://broker.test", ME, redis, identity=identity).post(
            Envelope(from_=ME, to=PEER, payload={}))

    assert sent == ["Bearer jwt-new", None]
