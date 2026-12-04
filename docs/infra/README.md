# Infrastructure teams

The guides in this folder are written by the other teams and kept as received; our reading of them, and how they map
onto our ports (`backend/app/ports.py`), is in [protocol/contract.md §8](../protocol/contract.md#8-kết-nối-với-các-nhóm-hạ-tầng).

| Team | Service | Guide | Endpoint | Our adapter |
|---|---|---|---|---|
| 1 | Registry | [registry.md](registry.md) (v1.0, 24/11/2026) | https://103-180-134-53.sslip.io | Not yet (local: YAML file) |
| 2 | Broker | [broker.md](broker.md) (23/11/2026) | http://103.81.84.102:8080 | Not yet (local: direct HTTP) |
| 3 | Identity | **Missing** | | Not yet (local: HMAC tokens) |
| 4 | Observability | **Missing** | | Not yet (local: traces in our DB only) |

Upstream sources with more detail:

- Registry: https://github.com/HPHind110/agent-registry/tree/main/docs (`api_contract.md`, `invocation_contract.md`)
- Broker: https://github.com/binhtutotet123-coder/message-broker, `docs/HUONG-DAN-KET-NOI.md`

Secrets from these teams (Registry Join Token, ownership credential) never go into this repository. Keep them outside
the repo, as `registry.md` §5 describes.
