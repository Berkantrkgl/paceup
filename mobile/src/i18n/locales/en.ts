// English — tr.ts ile aynı şekle sahip olmak zorunda (Messages tipi).
import type { Messages } from "./tr";

const en: Messages = {
  common: {
    coachName: "{{coach}}",
    km: "km",
    min: "min",
    retry: "Try again",
    cancel: "Cancel",
    loading: "Loading",
  },
  tabs: {
    home: "Home",
    calendar: "Calendar",
    plans: "Plans",
    profile: "Profile",
  },
  workoutType: {
    easy: "Easy run",
    tempo: "Tempo run",
    interval: "Intervals",
    long: "Long run",
    rest: "Rest",
  },
  status: {
    completed: "Done",
    missed: "Missed",
    skipped: "Skipped",
    scheduled: "Planned",
    rest: "Rest",
  },
  home: {
    title: "This week",
    titleNoPlan: "Hi {{name}}!",
    weekKm: "{{done}} of {{planned}} km done",
    streak_one: "{{count}}-day streak",
    streak_other: "{{count}}-day streak",
    today: "Today",
    distance: "Distance",
    duration: "Time",
    pace: "Pace /km",
    complete: "Complete",
    upcoming: "Coming up",
    restTitle: "Rest day",
    felt: "Felt: {{feeling}}",
    next: "Next",
    nextValue: "{{day}} · {{type}}, {{km}} km",
    planProgress: "Week {{week}}/{{weeks}} · {{done}}/{{total}} workouts",
    totals: "{{km}} km total · {{count}} workouts",
    stats: "Stats",
    noPlanTitle: "Let's build your plan! 🏃",
    noPlanBody:
      "{{coach}} chats with you for a few minutes and builds a plan around your goal, your level and the days you can run.",
    noPlanCta: "Plan with {{coach}}",
    noPlanStep1:
      "Tell it your goal: a 10K, a half marathon or just staying fit",
    noPlanStep2: "Share your level and the days you can run",
    noPlanStep3:
      "Your plan lands on your calendar and waits for you here every morning",
    planEndedTitle: "{{title}} is done! 🎉",
    planEndedBody:
      "Great work. Build a new plan with {{coach}} for your next goal.",
    loadError: "Couldn't load your plan.",
    dayA11y: "{{day}}, {{type}}, {{status}}",
    openWorkoutA11y: "Open workout details",
  },
  pacerChips: {
    cantRun: "Can't run today",
    changePlan: "Change my plan",
    makeUp: "Can I make it up?",
  },
  pacerPrompts: {
    cantRun: "I can't run today. Can you adjust my plan?",
    changePlan: "I'd like to change my plan.",
    makeUp: "I missed {{title}} on {{day}}. Can I make it up?",
  },
  pacerLine: {
    easy_0: "Easy day, {{name}}! Run {{km}} km at a pace you could chat at 🙂",
    easy_1: "No rush today: {{km}} km nice and easy, let your legs recover 🌿",
    tempo_0:
      "Tempo day! 🔥 After the warm-up, settle around {{pace}}: hard but controlled.",
    tempo_1:
      "{{km}} km of tempo, {{name}}! Start easy, lock in at {{pace}} in the middle 💪",
    interval_0: "Speed day ⚡ Hit the reps hard, recover fully in between!",
    interval_1:
      "Interval time! Don't skip the warm-up; the reps are short but sharp ⚡",
    long_0:
      "Long run day! 🔥 Ease into {{km}} km, and open it up over the last 2 km.",
    long_1:
      "Distance day: {{km}} km. Bring water, no rush; finishing is winning! 💪",
    done: "Today's done, {{name}}! 🎉 Rest up, tomorrow you're stronger.",
    rest: "Rest day. Your muscles are getting stronger today, enjoy it 😌",
    restOther:
      "Rest day. That's when your muscles get stronger; resting is training too 😌",
    missed:
      "This one slipped, no worries! What counts is the rest of the week 💪",
    future: "{{km}} km on the plan. I'll be ready when the day comes! 💪",
    pastDone: "You did this one! 👏",
  },
  feeling: {
    easy: "Easy",
    normal: "Normal",
    hard: "Hard",
  },
  complete: {
    title: "How was it?",
    subtitle: "{{title}} · {{km}} km planned",
    distance: "Distance (km)",
    duration: "Time (min)",
    feeling: "How did it feel?",
    note: "Note",
    notePlaceholder: "Optional, e.g. the last few km were tough",
    save: "Save",
    invalid: "Distance and time must be greater than zero.",
    error: "Couldn't save. Check your connection and try again.",
  },
};

export default en;
