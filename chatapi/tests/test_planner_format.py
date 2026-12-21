import unittest

from agent.utils.tools import normalize_planner_workouts


class PlannerFormatTests(unittest.TestCase):
    def test_compact_rows(self):
        out = normalize_planner_workouts([[0, "easy", 4.0, 400, "Başla", ""]])
        self.assertEqual(out[0]["day_offset"], 0)
        self.assertEqual(out[0]["title"], "Başla")

    def test_old_objects_still_work(self):
        out = normalize_planner_workouts([{"day_offset": 2, "workout_type": "long"}])
        self.assertEqual(out[0]["workout_type"], "long")

    def test_bad_rows_skipped(self):
        self.assertEqual(normalize_planner_workouts([[1, "easy"], "x"]), [])
        with self.assertRaises(ValueError):
            normalize_planner_workouts("x")


if __name__ == "__main__":
    unittest.main()
