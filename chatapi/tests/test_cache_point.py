import unittest

from langchain_core.messages import HumanMessage, ToolMessage

from agent.utils.nodes import CACHE_POINT, with_cache_point


class CachePointTests(unittest.TestCase):
    def test_appends_to_last_message_only(self):
        msgs = [HumanMessage(content="a"), HumanMessage(content="b")]
        out = with_cache_point(msgs)
        self.assertEqual(out[0].content, "a")
        self.assertEqual(out[-1].content[-1], CACHE_POINT)
        self.assertEqual(msgs[-1].content, "b")  # durum değişmez

    def test_tool_message(self):
        out = with_cache_point([ToolMessage(content="ok", tool_call_id="t1")])
        self.assertEqual(out[0].content[-1], CACHE_POINT)

    def test_empty(self):
        self.assertEqual(with_cache_point([]), [])


if __name__ == "__main__":
    unittest.main()
