import unittest

from agent.utils.prompts import (
    AGENT_SYSTEM_PROMPT_TEMPLATE,
    coach_name,
    language_rule,
    normalize_language,
)


class LanguageTests(unittest.TestCase):
    def test_normalize(self):
        self.assertEqual(normalize_language("en-US"), "en")
        self.assertEqual(normalize_language("tr"), "tr")
        self.assertIsNone(normalize_language(None))
        self.assertIsNone(normalize_language(""))
        self.assertIsNone(normalize_language("e1"))

    def test_shipped_app_keeps_turkish_and_spark(self):
        # Mağazadaki sürüm language göndermez: davranış değişmemeli
        self.assertEqual(coach_name(None), "Spark")
        self.assertEqual(language_rule(None), "- HER ZAMAN Türkçe konuş.")

    def test_v11_mirrors_user_language(self):
        self.assertEqual(coach_name("en"), "Pacer")
        rule = language_rule("en")
        self.assertIn("O DİLDE", rule)
        self.assertIn("English", rule)

    def test_plan_change_tools_only_for_v11(self):
        from agent.utils.prompts import plan_change_rules
        self.assertEqual(plan_change_rules(None), "")
        self.assertIn("apply_plan_changes", plan_change_rules("tr"))

    def test_template_formats(self):
        text = AGENT_SYSTEM_PROMPT_TEMPLATE.format(
            coach_name="Pacer",
            language_rule=language_rule("tr"),
            summary="-",
            user_info="{}",
            language_reminder="",
            plan_change_rules="",
        )
        self.assertIn("Sen **Pacer**", text)
        self.assertNotIn("{language_rule}", text)


if __name__ == "__main__":
    unittest.main()
