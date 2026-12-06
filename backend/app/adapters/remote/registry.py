"""Registry (Team 1): discovery over `GET /v1/agents` (docs/infra/registry-new.md §5).

Registration happens once on the Registry Dashboard, and Team 1's Companion keeps the card ONLINE by polling our
`/health`. Team 1 forbids a second heartbeat for the same ID, so `register` and `heartbeat` do nothing here.
"""

from __future__ import annotations

import logging
import re
from typing import Any

import httpx

from app.contracts import AgentCard, AgentStatus
from app.ports import InfraError

log = logging.getLogger(__name__)

STATUS: dict[str, AgentStatus] = {"ONLINE": "online", "SUSPECT": "degraded"}
GROUP = re.compile(r"^(team_\d+)")


def to_card(view: dict[str, Any]) -> AgentCard:
    """Team 1's AgentView, in the shape of contract §1."""
    agent_id = str(view["agent_id"])
    match = GROUP.match(agent_id)
    return AgentCard(
        agent_id=agent_id,
        group_id=match.group(1) if match else agent_id,
        domain=str(view.get("domain", "")),
        capabilities=[str(c) for c in view.get("capabilities", [])],
        endpoint=str(view.get("endpoint", "")),
        status=STATUS.get(str(view.get("status")), "offline"),
        version=str(view.get("version", "1.0")),
    )


class HttpRegistry:
    def __init__(self, http: httpx.AsyncClient, base_url: str) -> None:
        self._http = http
        self._base_url = base_url.rstrip("/")

    async def register(self, card: AgentCard) -> None:
        log.info("registry is remote: %s is registered on the Dashboard and kept ONLINE by the Companion",
                 card.agent_id)

    async def heartbeat(self, agent_id: str, status: AgentStatus) -> None:
        return None

    async def find_by_capability(self, capability: str) -> list[AgentCard]:
        return await self._discover({"capability": capability})

    async def list_agents(self) -> list[AgentCard]:
        return await self._discover({})

    async def _discover(self, params: dict[str, str]) -> list[AgentCard]:
        try:
            resp = await self._http.get(f"{self._base_url}/v1/agents", params=params, timeout=5.0)
        except httpx.HTTPError as exc:
            raise InfraError(f"registry unreachable: {type(exc).__name__}") from exc
        if resp.status_code != 200:
            raise InfraError(f"registry returned {resp.status_code}")
        try:
            views = resp.json()
            cards = [to_card(v) for v in views]
        except (ValueError, KeyError, TypeError) as exc:
            raise InfraError("registry sent an unreadable agent list") from exc
        # The registry only lists ONLINE agents by default; SUSPECT ones are kept, as `degraded`.
        return [c for c in cards if c.status != "offline"]

    async def ping(self) -> bool:
        try:
            resp = await self._http.get(f"{self._base_url}/v1/health", timeout=5.0)
        except httpx.HTTPError:
            return False
        return resp.status_code == 200
