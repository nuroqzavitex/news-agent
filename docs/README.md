# Docs

| Folder | What | Language |
|---|---|---|
| [design/spec.md](design/spec.md) | Full specification: scope, architecture, data model, reliability, demo scenarios, plan | Vietnamese |
| [design/adr/](design/adr/) | Architecture decision records | Vietnamese |
| [protocol/contract.md](protocol/contract.md) | Agent contract proposed to the class: Agent Card, Envelope, auth, errors, retry, capability schemas, how we connect to Teams 1–4 | Vietnamese |
| [infra/](infra/) | Connection guides published by the infrastructure teams, kept as received | Vietnamese |

Where to start:

- New to the project: the repository [README](../README.md), then [design/spec.md](design/spec.md) §1–3.
- Calling this agent from another team: [protocol/contract.md](protocol/contract.md).
- Writing a remote adapter (`backend/app/adapters/`): [infra/](infra/) for the team's API, then
  [protocol/contract.md](protocol/contract.md) §8 for how it maps onto our ports.

Conventions: a new architecture decision gets the next number in `design/adr/`. A guide received from another team
goes into `infra/` under the service's name and gets a row in [infra/README.md](infra/README.md). When the code changes
the contract, update `protocol/contract.md` in the same commit.
