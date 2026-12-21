"""Sends a chat message to a Claude model through the Anthropic API."""

import asyncio
import logging

import anthropic
from anthropic import AsyncAnthropic

from app.config import Settings

logger = logging.getLogger(__name__)

# Max time for the readiness check: below the probe's timeoutSeconds (3 s in infra/k8s), as
# in the NestJS services (READINESS_CHECK_TIMEOUT_MS).
READINESS_CHECK_TIMEOUT_SECONDS = 1.5


class Copilot:
    """One message in, one answer out. No system prompt, no history."""

    def __init__(self, client: AsyncAnthropic, settings: Settings) -> None:
        """Wrap an existing client, so tests can pass a fake one.

        :param client: The Anthropic client; its timeout applies to every call.
        :param settings: The model and max_tokens for each request.
        """
        self._client = client
        self._settings = settings
        # Last readiness result, so the log shows changes only. None: not checked yet.
        self._last_reachable: bool | None = None

    @classmethod
    def from_settings(cls, settings: Settings) -> "Copilot":
        """Create a Copilot with its own client.

        Uses ANTHROPIC_API_KEY from the settings when set; otherwise the SDK looks for
        credentials (an `ant auth login` profile) on the first request, so the service starts
        without them.

        :param settings: The service settings.
        :returns: A Copilot that owns its client; call close() on shutdown.
        """
        secret = settings.anthropic_api_key
        # `or None`: an empty ANTHROPIC_API_KEY= (as in .env.example) means "not set".
        api_key = (secret.get_secret_value() if secret else "") or None
        client = AsyncAnthropic(
            api_key=api_key,
            timeout=settings.anthropic_timeout_seconds,
            # No retries: one attempt must end before the proxies in front give up (18-20 s).
            max_retries=0,
        )
        return cls(client, settings)

    async def answer(self, message: str) -> str:
        """Send the message to the model and return its text.

        :param message: The user's message.
        :returns: The text blocks of the response, joined.
        :raises anthropic.AnthropicError: The call failed (timeout, connection, HTTP status,
            missing credentials).
        """
        response = await self._client.messages.create(
            model=self._settings.anthropic_model,
            max_tokens=self._settings.anthropic_max_tokens,
            messages=[{"role": "user", "content": message}],
            # Low effort: less thinking, so the answer arrives within the timeout.
            output_config={"effort": "low"},
        )
        # content is a list of typed blocks (thinking, text, ...); keep only the text.
        return "".join(block.text for block in response.content if block.type == "text")

    async def is_reachable(self) -> bool:
        """Check that the Anthropic API answers with these credentials and this model.

        Looks up the model (GET /v1/models/{id}): no tokens, so free, and it fails on a
        missing or invalid key, an unknown model, or no connection. Logs only changes (down,
        back up), not every probe.

        :returns: True if the lookup succeeded within READINESS_CHECK_TIMEOUT_SECONDS.
        """
        try:
            # asyncio.timeout bounds the whole call; the SDK's timeout is per network phase.
            async with asyncio.timeout(READINESS_CHECK_TIMEOUT_SECONDS):
                await self._client.models.retrieve(self._settings.anthropic_model)
            up = True
        except (anthropic.AnthropicError, TimeoutError) as error:
            up = False
            if self._last_reachable is not False:
                logger.warning("anthropic down: %s", type(error).__name__)
        if up and self._last_reachable is False:
            logger.info("anthropic back up")
        self._last_reachable = up
        return up

    async def close(self) -> None:
        """Close the client's HTTP connection pool."""
        await self._client.close()
