import unittest

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from agent.utils.helper_agents import _summary_transcript, split_for_summary
from agent.utils.state import custom_add_messages


def turn(i):
    ai = AIMessage(content=f"cevap {i}", tool_calls=[{"name": "request_program_setup", "args": {}, "id": f"t{i}"}])
    return [HumanMessage(content=f"soru {i}"), ai, ToolMessage(content=f"- Hedef: 10K ({i})", tool_call_id=f"t{i}")]


class SummaryTests(unittest.TestCase):
    def test_cut_starts_at_user_message(self):
        msgs = [m for i in range(20) for m in turn(i)]  # 60 mesaj
        cut = split_for_summary(msgs, 12)
        self.assertIsInstance(msgs[cut], HumanMessage)
        self.assertLessEqual(len(msgs) - cut, 12)
        # kuyrukta her araç yanıtının çağrısı da var
        tail = msgs[cut:]
        call_ids = {tc["id"] for m in tail for tc in (getattr(m, "tool_calls", None) or [])}
        for m in tail:
            if isinstance(m, ToolMessage):
                self.assertIn(m.tool_call_id, call_ids)

    def test_no_user_message_keeps_last(self):
        msgs = [AIMessage(content="a"), AIMessage(content="b")]
        self.assertEqual(split_for_summary(msgs, 12), 1)

    def test_transcript_keeps_form_answers(self):
        text = _summary_transcript(turn(1))
        self.assertIn("[FORM CEVABI]: - Hedef: 10K", text)
        self.assertIn("[KULLANICI]: soru 1", text)

    def test_reducer_replaces_with_tail(self):
        tail = turn(9)
        self.assertEqual(custom_add_messages(turn(1), tail + ["summarize_command"]), tail)


if __name__ == "__main__":
    unittest.main()
