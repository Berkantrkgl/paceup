import unittest

from agent.utils.helper_functions import format_tool_response, preferences_from_tool


class ToolAnswerTests(unittest.TestCase):
    def test_preferences_from_raw_answer(self):
        prefs = preferences_from_tool(
            {"goal": "10 Kilometre", "mode": "ai_decide", "value": "auto", "start_date": "2026-12-22"}
        )
        self.assertEqual(prefs["program_mode"], "ai_decide")
        self.assertEqual(prefs["start_date"], "2026-12-22")
        self.assertEqual(preferences_from_tool("metin"), {})

    def test_setup_text_per_mode(self):
        ai = format_tool_response("request_program_setup", {"goal": "Maraton", "mode": "ai_decide", "value": "auto"})
        self.assertIn("koçun belirlemesini", ai)
        self.assertNotIn("auto hafta", ai)
        race = format_tool_response("request_program_setup", {"mode": "race_date", "value": "2027-03-01"})
        self.assertIn("2027-03-01", race)
        self.assertNotIn("2027-03-01 hafta", race)
        weeks = format_tool_response("request_program_setup", {"mode": "duration", "value": "8"})
        self.assertIn("8 hafta", weeks)


if __name__ == "__main__":
    unittest.main()
