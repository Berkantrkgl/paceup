"""Güvenlik regresyon testleri (DB/Bedrock gerektirmez).

    cd chatapi && DJANGO_SECRET_KEY=test python -m unittest discover tests
"""
import asyncio
import datetime
import os
import unittest

os.environ.setdefault("DJANGO_SECRET_KEY", "test")
os.environ.setdefault("AWS_DEFAULT_REGION", "eu-central-1")

import jwt
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from langgraph.checkpoint.base import get_checkpoint_metadata
from pydantic import ValidationError

import main
from agent.utils.helper_functions import AuthTokens, internal_usage_signature
from agent.utils.tools import CreatePlanInput

SECRET = os.environ["DJANGO_SECRET_KEY"]


def token(token_type):
    exp = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(minutes=5)
    return jwt.encode({"user_id": "u-1", "token_type": token_type, "exp": exp}, SECRET, algorithm="HS256")


def verify(raw):
    creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials=raw)
    return asyncio.run(main.verify_token(creds))


class VerifyTokenTests(unittest.TestCase):
    def test_access_token_accepted(self):
        self.assertEqual(verify(token("access"))["user_id"], "u-1")

    def test_refresh_token_rejected_as_bearer(self):
        with self.assertRaises(HTTPException) as ctx:
            verify(token("refresh"))
        self.assertEqual(ctx.exception.status_code, 401)


class CheckpointMetadataTests(unittest.TestCase):
    def test_tokens_never_reach_checkpoint_metadata(self):
        config = {"configurable": {
            "thread_id": "t", "user_id": "u-1",
            "auth": AuthTokens("ACCESS-SECRET", "REFRESH-SECRET"),
        }}
        meta = get_checkpoint_metadata(config, {})
        self.assertEqual(meta.get("user_id"), "u-1")  # ownership check depends on this
        self.assertNotIn("ACCESS-SECRET", repr(meta))
        self.assertNotIn("REFRESH-SECRET", repr(meta))


class InternalSignatureTests(unittest.TestCase):
    def test_matches_django_derivation(self):
        import hashlib, hmac
        expected = hmac.new(SECRET.encode(), b"paceup-internal-token-usage", hashlib.sha256).hexdigest()
        self.assertEqual(internal_usage_signature(), expected)


class PlanInputTests(unittest.TestCase):
    def base(self, weeks):
        return dict(title="x", start_date="2027-01-04", duration_weeks=weeks, selected_days=["Mon"], goal="10K")

    def test_week_bounds(self):
        CreatePlanInput(**self.base(24))
        for bad in (0, 25, 500):
            with self.assertRaises(ValidationError):
                CreatePlanInput(**self.base(bad))


class RateLimitTests(unittest.TestCase):
    def test_limit_per_user(self):
        main._recent_requests.clear()
        for _ in range(main.CHAT_RATE_LIMIT):
            self.assertFalse(main.rate_limited("u-rl"))
        self.assertTrue(main.rate_limited("u-rl"))
        self.assertFalse(main.rate_limited("someone-else"))


if __name__ == "__main__":
    unittest.main()
