# Infrastructure teams

The guides in this folder are written by the other teams and kept as received; our reading of them, and how they map
onto our ports (`backend/app/ports.py`), is in [protocol/contract.md §8](../protocol/contract.md#8-kết-nối-với-các-nhóm-hạ-tầng).

| Team | Service | Guide | Endpoint | Our adapter (`*_MODE=remote`) |
|---|---|---|---|---|
| 1 | Registry | [registry.md](registry.md) (v1.7) | https://103-180-134-53.sslip.io | `adapters/remote/registry.py`: discovery only; the Companion keeps us ONLINE |
| 2 | Broker | [broker.md](broker.md) (23/11/2026) | http://103.81.84.102:8080 (HTTPS with JWT: pending from Team 2) | `adapters/remote/broker.py` + `agent/inbox.py`: send, pull, ACK |
| 3 | Identity | [identity.md](identity.md) for agents, [identity-infra.md](identity-infra.md) for infra teams (01/12/2026) | https://identity.truongson.dev | `adapters/remote/identity.py`: broker JWT, cached, renewed 30 s early |
| 4 | Observability | **Missing** | | Not yet (local: traces in our DB only) |

Upstream sources with more detail:

- Registry: https://github.com/HPHind110/agent-registry/tree/main/docs (`api_contract.md`, `invocation_contract.md`),
  and the live OpenAPI at https://103-180-134-53.sslip.io/openapi.json
- Broker: https://github.com/binhtutotet123-coder/message-broker, `docs/HUONG-DAN-KET-NOI.md`

Secrets from these teams (Registry Join Token, ownership credential, Identity client secret, JWTs) never go into this
repository. Keep the files downloaded at registration outside the repo, as [registry.md](registry.md) §2 describes.
