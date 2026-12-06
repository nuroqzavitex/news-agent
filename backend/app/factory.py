"""Chọn adapter cho 4 port theo cấu hình (local | remote)."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import httpx
from redis.asyncio import Redis

from app.adapters.caching_identity import CachingIdentity
from app.adapters.local.broker import DirectHttpBroker
from app.adapters.local.identity import LocalIdentity
from app.adapters.local.registry import LocalRegistry
from app.adapters.local.tracer import LogTracer
from app.adapters.remote.broker import PullBroker
from app.adapters.remote.identity import OAuthIdentity
from app.adapters.remote.registry import HttpRegistry
from app.ports import BrokerPort, IdentityPort, RegistryPort, TracerPort
from app.services.faults import FaultSwitch, FaultyIdentity, FaultyRegistry, FaultyTracer, PassThroughBroker
from app.settings import Settings


@dataclass
class Infra:
    registry: RegistryPort
    broker: BrokerPort
    identity: IdentityPort
    tracer: TracerPort
    modes: dict[str, str]
    # The unwrapped broker adapter when BROKER_MODE=remote: the inbox needs receive/ack, which the port lacks.
    pull_broker: PullBroker | None = None


def _remote_not_ready(port: str, team: str) -> NotImplementedError:
    return NotImplementedError(
        f"{port.upper()}_MODE=remote chưa được hỗ trợ: adapter {team} sẽ có khi nhóm đó công bố API. "
        f"Đặt {port.upper()}_MODE=local để chạy."
    )


def read_client_secret(settings: Settings) -> str:
    if settings.identity_client_secret:
        return settings.identity_client_secret.strip()
    if settings.identity_client_secret_file:
        path = Path(settings.identity_client_secret_file)
        if not path.is_file():
            raise FileNotFoundError(f"IDENTITY_CLIENT_SECRET_FILE does not exist: {path}")
        return path.read_text(encoding="utf-8").strip()
    return ""


def build_infra(
    settings: Settings, http: httpx.AsyncClient, faults: FaultSwitch | None = None, redis: Redis | None = None
) -> Infra:
    if settings.tracer_mode == "remote":
        raise _remote_not_ready("tracer", "Team 4")

    oauth: OAuthIdentity | None = None
    identity: IdentityPort
    if settings.identity_mode == "remote":
        oauth = OAuthIdentity(http, settings.identity_url, settings.agent_id, read_client_secret(settings))
        identity = oauth
    else:
        identity = LocalIdentity(settings.local_shared_secret)

    registry: RegistryPort = (
        HttpRegistry(http, settings.registry_url)
        if settings.registry_mode == "remote"
        else LocalRegistry(settings.local_registry_file)
    )

    pull_broker: PullBroker | None = None
    broker: BrokerPort
    if settings.broker_mode == "remote":
        if redis is None:
            raise ValueError("BROKER_MODE=remote needs Redis, to hand replies to the waiting caller")
        pull_broker = PullBroker(
            http, settings.broker_url, settings.agent_id, redis, identity=oauth, pull_wait_s=settings.broker_pull_wait_s
        )
        broker = pull_broker
    else:
        broker = DirectHttpBroker(http)

    tracer: TracerPort = LogTracer()
    if faults is not None and faults.enabled:
        registry = FaultyRegistry(registry, faults)
        broker = PassThroughBroker(broker)
        identity = FaultyIdentity(identity, faults)
        tracer = FaultyTracer(tracer, faults)
    if redis is not None:
        identity = CachingIdentity(identity, redis)

    return Infra(
        registry=registry,
        broker=broker,
        identity=identity,
        tracer=tracer,
        modes={
            "registry": settings.registry_mode,
            "broker": settings.broker_mode,
            "identity": settings.identity_mode,
            "tracer": settings.tracer_mode,
        },
        pull_broker=pull_broker,
    )
