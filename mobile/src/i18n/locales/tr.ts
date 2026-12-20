// Türkçe — kaynak dil. Yeni bir metin önce buraya, sonra en.ts'e eklenir.
// Koçun adı her metinde {{coach}} olarak geçer; adı i18n/index.ts'teki
// COACH_NAME belirler.
const tr = {
  common: {
    coachName: "{{coach}}",
  },
  tabs: {
    home: "Ana Sayfa",
    calendar: "Takvim",
    plans: "Planlama",
    profile: "Profil",
  },
};

export default tr;
export type Messages = typeof tr;
