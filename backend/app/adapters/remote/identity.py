"""Identity (Team 3): an OAuth 2 client-credentials JWT for the broker (docs/infra/auth-agent.md).

The token authenticates *this* agent to the broker. Agents do not verify each other's JWTs: the broker checks that
`from` matches the token, so a message pulled from the broker already carries a verified sender. Inbound tokens
only reach `validate` on the direct `POST /messages` path, which remote mode does not use, so it rejects them.
"""

from __future__ import annotations

import asyncio
import logging
import time

import httpx

from app.contracts import Principal
from app.ports import InfraError

log = logging.getLogger(__name__)

BROKER_RESOURCE = "urn:mi4304:staging:broker"
BROKER_SCOPES = "broker:send broker:receive broker:ack"
# Ask for a new token this long before the old one expires, so it never runs out mid-request.
REFRESH_BEFORE_S = 30.0


class OAuthIdentity:
    def __init__(self, http: httpx.AsyncClient, base_url: str, agent_id: str, client_secret: str) -> None:
        self._http = http
        self._base_url = base_url.rstrip("/")
        self._agent_id = agent_id
        self._secret = client_secret
        self._token: str | None = None
        self._expires_at = 0.0
        self._lock = asyncio.Lock()

    async def issue_token(self, agent_id: str) -> str:
        if agent_id != self._agent_id:
            raise InfraError(f"Identity only holds the secret of {self._agent_id}, not {agent_id}")
        if self._fresh():
            assert self._token is not None
            return self._token
        async with self._lock:
            if not self._fresh():
                await self._fetch()
        assert self._token is not None
        return self._token

    def invalidate(self) -> None:
        """Forget the cached token, after the broker answered 401 to it."""
        self._token, self._expires_at = None, 0.0

    def _fresh(self) -> bool:
        return self._token is not None and time.monotonic() < self._expires_at - REFRESH_BEFORE_S

    async def _fetch(self) -> None:
        if not self._secret:
            raise InfraError("IDENTITY_MODE=remote needs IDENTITY_CLIENT_SECRET or IDENTITY_CLIENT_SECRET_FILE")
        try:
            resp = await self._http.post(
                f"{self._base_url}/oauth/token",
                auth=(self._agent_id, self._secret),
                data={"grant_type": "client_credentials", "resource": BROKER_RESOURCE, "scope": BROKER_SCOPES},
                timeout=10.0,
            )
        except httpx.HTTPError as exc:
            raise InfraError(f"identity unreachable: {type(exc).__name__}") from exc
        if resp.status_code != 200:
            # The body names the OAuth error (invalid_client, invalid_scope...) and never echoes the secret.
            raise InfraError(f"identity returned {resp.status_code}: {_oauth_error(resp)}")
        try:
            body = resp.json()
            token = str(body["access_token"])
            expires_in = float(body.get("expires_in", 300))
        except (ValueError, KeyError, TypeError) as exc:
            raise InfraError("identity sent an unreadable token response") from exc
        self._token = token
        self._expires_at = time.monotonic() + expires_in
        log.info("got a broker token for %s, valid %ds", self._agent_id, int(expires_in))

    async def validate(self, token: str) -> Principal | None:
        return None

    async def ping(self) -> bool:
        try:
            resp = await self._http.get(f"{self._base_url}/.well-known/oauth-authorization-server", timeout=5.0)
        except httpx.HTTPError:
            return False
        return resp.status_code == 200


def _oauth_error(resp: httpx.Response) -> str:
    try:
        return str(resp.json().get("error", "unknown error"))
    except ValueError:
        return "unknown error"
