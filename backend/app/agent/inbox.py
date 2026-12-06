"""BrokerInbox: reads our broker mailbox when BROKER_MODE=remote (contract §8.2).

One mailbox holds two kinds of message:
- requests from other agents: run through the same MessageHandler as `POST /messages`, reply with `/send`, then ACK;
- replies to our own requests: handed to the waiting `PullBroker.send` call, then ACK.

The broker delivers at least once. A message is ACKed `success` once its reply has been sent (an error reply
included: asking again would not change it), and `failed` when the reply could not be sent, so the broker delivers
it again; the handler's dedup then answers from the stored reply instead of doing the work twice.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging

from app.adapters.remote.broker import PullBroker, RecipientUnknown
from app.agent.handler import MessageHandler
from app.contracts import Envelope

log = logging.getLogger(__name__)

RETRY_DELAYS_S = (1.0, 2.0, 5.0, 10.0, 30.0)


class BrokerInbox:
    def __init__(self, broker: PullBroker, handler: MessageHandler, concurrency: int = 8) -> None:
        self._broker = broker
        self._handler = handler
        self._slots = asyncio.Semaphore(concurrency)
        # The broker re-delivers a message that is not ACKed within a few seconds, even while we still work on it.
        self._in_flight: set[str] = set()
        self._tasks: set[asyncio.Task[None]] = set()

    async def run(self) -> None:
        failures = 0
        log.info("pulling messages for %s from the broker", self._broker.agent_id)
        try:
            while True:
                try:
                    items = await self._broker.receive()
                except Exception as exc:  # noqa: BLE001 — a broker outage must not stop the agent
                    delay = RETRY_DELAYS_S[min(failures, len(RETRY_DELAYS_S) - 1)]
                    failures += 1
                    log.warning("broker receive failed (%s); retrying in %gs", exc, delay)
                    await asyncio.sleep(delay)
                    continue
                failures = 0
                for envelope, raw in items:
                    message_id = str(raw.get("message_id") or "")
                    if not message_id or message_id in self._in_flight:
                        continue
                    self._in_flight.add(message_id)
                    await self._slots.acquire()
                    task = asyncio.create_task(self._process(message_id, envelope))
                    self._tasks.add(task)
                    task.add_done_callback(self._tasks.discard)
        finally:
            for task in list(self._tasks):
                task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await asyncio.gather(*self._tasks, return_exceptions=True)

    async def _process(self, message_id: str, envelope: Envelope | None) -> None:
        try:
            success = await self._handle(message_id, envelope)
            try:
                await self._broker.ack(message_id, success)
            except Exception as exc:  # noqa: BLE001 — without the ACK the broker delivers again; dedup covers it
                log.warning("ACK of %s failed: %s", message_id, exc)
        finally:
            self._in_flight.discard(message_id)
            self._slots.release()

    async def _handle(self, message_id: str, envelope: Envelope | None) -> bool:
        if envelope is None:
            log.warning("dropping unreadable broker message %s", message_id)
            return True
        if envelope.type != "request":
            if envelope.reply_to:
                await self._broker.deliver_reply(envelope)
            else:
                log.info("ignoring %s %s from %s: not a request, not a reply", envelope.type, message_id,
                         envelope.from_)
            return True

        result = await self._handler.handle(envelope.wire(), sender_verified=True)
        try:
            await self._broker.post(result.envelope)
        except RecipientUnknown:
            log.warning("cannot reply to %s: the broker does not know it; dropping %s", envelope.from_, message_id)
            return True
        except Exception as exc:  # noqa: BLE001
            log.warning("reply to %s failed (%s); the broker will deliver it again", message_id, exc)
            return False
        return True
