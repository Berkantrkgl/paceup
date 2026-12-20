// Türkçe — kaynak dil. Yeni bir metin önce buraya, sonra en.ts'e eklenir.
// Koçun adı her metinde {{coach}} olarak geçer; adı i18n/index.ts'teki
// COACH_NAME belirler.
const tr = {
  common: {
    coachName: "{{coach}}",
    km: "km",
    min: "dk",
    retry: "Tekrar dene",
    cancel: "Vazgeç",
    loading: "Yükleniyor",
  },
  tabs: {
    home: "Ana Sayfa",
    calendar: "Takvim",
    plans: "Planlama",
    profile: "Profil",
  },
  workoutType: {
    easy: "Hafif koşu",
    tempo: "Tempo koşusu",
    interval: "İnterval",
    long: "Uzun koşu",
    rest: "Dinlenme",
  },
  status: {
    completed: "Tamamlandı",
    missed: "Kaçırıldı",
    skipped: "Atlandı",
    scheduled: "Planlandı",
    rest: "Dinlenme",
  },
  home: {
    title: "Bu hafta",
    titleNoPlan: "Merhaba {{name}}!",
    weekKm: "{{done}} / {{planned}} km tamamlandı",
    streak_one: "{{count}} gün seri",
    streak_other: "{{count}} gün seri",
    today: "Bugün",
    distance: "Mesafe",
    duration: "Süre",
    pace: "Tempo /km",
    complete: "Tamamla",
    upcoming: "Günü bekleniyor",
    restTitle: "Dinlenme günü",
    felt: "His: {{feeling}}",
    next: "Sıradaki",
    nextValue: "{{day}} · {{type}}, {{km}} km",
    planProgress: "Hafta {{week}}/{{weeks}} · {{done}}/{{total}} antrenman",
    totals: "Toplam {{km}} km · {{count}} antrenman",
    stats: "İstatistikler",
    noPlanTitle: "Haydi planını kuralım! 🏃",
    noPlanBody:
      "{{coach}} seninle birkaç dakika konuşup hedefine, seviyene ve müsait günlerine göre bir plan hazırlar.",
    noPlanCta: "{{coach}}'la planını kur",
    noPlanStep1: "Hedefini anlat: 10K, yarı maraton ya da sadece formda kalmak",
    noPlanStep2: "Seviyeni ve hangi günler koşabileceğini söyle",
    noPlanStep3: "Planın takvimine düşer; her sabah burada seni bekler",
    planEndedTitle: "{{title}} bitti! 🎉",
    planEndedBody:
      "Harika iş çıkardın. Sıradaki hedef için {{coach}}'la yeni bir plan kur.",
    loadError: "Plan yüklenemedi.",
    dayA11y: "{{day}}, {{type}}, {{status}}",
    openWorkoutA11y: "Antrenman detayını aç",
  },
  pacerChips: {
    cantRun: "Bugün koşamam",
    changePlan: "Planı değiştir",
    makeUp: "Telafi edebilir miyim?",
  },
  pacerPrompts: {
    cantRun: "Bugün koşamayacağım. Planımı buna göre ayarlar mısın?",
    changePlan: "Planımda değişiklik yapmak istiyorum.",
    makeUp:
      "{{day}} günkü {{title}} antrenmanını kaçırdım. Telafi edebilir miyim?",
  },
  pacerLine: {
    easy_0:
      "Hafif gün, {{name}}! {{km}} km'yi konuşabileceğin rahatlıkta koş 🙂",
    easy_1: "Bugün acele yok: {{km}} km sakin tempo, bacakların dinlensin 🌿",
    tempo_0:
      "Tempo günü! 🔥 Isındıktan sonra {{pace}} civarına otur; zor ama kontrollü.",
    tempo_1:
      "{{km}} km tempo, {{name}}! Rahat başla, ortada {{pace}}'a yerleş 💪",
    interval_0: "Hız günü ⚡ Tekrarlarda gaza bas, aralarda tam toparlan!",
    interval_1: "İnterval vakti! Isınmayı atlama; tekrarlar kısa ama sert ⚡",
    long_0:
      "Uzun koşu günü! 🔥 {{km}} km'ye rahat başla, son 2 km'de açabilirsin.",
    long_1:
      "Bugün mesafe günü: {{km}} km. Su al, acele etme; bitirmek kazanmak! 💪",
    done: "Bugünü hallettin {{name}}! 🎉 Dinlen, yarın daha güçlüsün.",
    rest: "Bugün dinlenme. Kasların bugün güçleniyor, tadını çıkar 😌",
    restOther:
      "Dinlenme günü. Kaslar o gün güçlenir; dinlenmek de antrenmanın parçası 😌",
    missed: "Bu kaçtı, dert etme! Önemli olan haftanın geri kalanı 💪",
    future: "Plana göre {{km}} km. O gün geldiğinde hazırım! 💪",
    pastDone: "Bunu yaptın! 👏",
  },
  feeling: {
    easy: "Kolay",
    normal: "Normal",
    hard: "Zor",
  },
  complete: {
    title: "Nasıldı?",
    subtitle: "{{title}} · plan {{km}} km",
    distance: "Mesafe (km)",
    duration: "Süre (dk)",
    feeling: "Nasıl hissettirdi?",
    note: "Not",
    notePlaceholder: "İsteğe bağlı, ör. son kilometreler ağırdı",
    save: "Kaydet",
    invalid: "Mesafe ve süre sıfırdan büyük olmalı.",
    error: "Kaydedilemedi. Bağlantını kontrol edip tekrar dene.",
  },
};

export default tr;
export type Messages = typeof tr;
