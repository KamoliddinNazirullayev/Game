// Product Spec (20.12.2026) da foydalanuvchi o'zi yozgan maqsadlar. Ular avtomatik yaratilmaydi (qoida 9):
// ilovada ro'yxat sifatida ko'rsatiladi, foydalanuvchi tahrirlab tasdiqlasa, keyingina maqsad bo'ladi.
// Raqam yoki muddat spec'da bo'lmasa, bo'sh qoldiriladi (qoida 8).
export const GOAL_SUGGESTIONS = [
  { key: 'income-10k', area: 'business', title: 'Oylik sof daromad $10,000+', target_value: 10000, unit: 'USD', target_date: '2027-12-31', source: '2027-yil oxirigacha $10,000+ oylik sof daromad' },
  { key: 'synonym-turnover', area: 'business', title: 'Synonym Agency: oylik oborot $20,000+', target_value: 20000, unit: 'USD', source: 'Synonym Agency: $20,000+ oylik oborot' },
  { key: 'synonym-clients', area: 'business', title: 'Synonym Agency: 15 ta faol mijoz', target_value: 15, unit: 'mijoz', source: '15 ta faol mijoz' },
  { key: 'synonym-check', area: 'business', title: "O'rtacha chek $1,000+", target_value: 1000, unit: 'USD', source: '$1,000+ o\u2018rtacha chek' },
  { key: 'daraja-mock', area: 'business', title: 'Daraja Mock: oylik monetizatsiya $500+', target_value: 500, unit: 'USD', source: 'Daraja Mock: $500+ oylik monetizatsiya' },
  { key: 'savings', area: 'finance', title: "Oyiga $2,000\u20133,000 jamg'arish", target_value: 2000, unit: 'USD', source: 'Oyiga $2,000\u20133,000 jamg\u2018arish istagi' },
  { key: 'emergency-fund', area: 'finance', title: 'Favqulodda moliyaviy zaxira yaratish', source: 'Favqulodda moliyaviy zaxira yaratish' },
  { key: 'diversify', area: 'finance', title: 'Daromad manbalarini diversifikatsiya qilish', source: 'Daromad manbalarini diversifikatsiya qilish' },
  { key: 'financial-freedom', area: 'finance', title: 'Moliyaviy erkinlikka erishish', source: 'Moliyaviy erkinlikka erishish' },
];

// v2.0 spec (bo'lim 5): taklif qilingan faol fokuslar. Avtomatik tasdiqlanmaydi; raqamlarni foydalanuvchi kiritadi.
export const FOCUS_SUGGESTIONS = [
  { key: 'focus-acquisition', focus: true, area: 'business', title: "Synonym uchun bashorat qilinadigan mijoz jalb qilish tizimi",
    description: "Maqsadli segmentlar, prospektlar bazasi, outbound taklif, savdo jarayoni, CRM va konversiya tahlili.",
    measure: "Oyiga yangi mijozlar soni", unit: 'mijoz', source: "1. Synonym Agency uchun bashorat qilinadigan mijoz jalb qilish tizimini qurish" },
  { key: 'focus-finance', focus: true, area: 'finance', title: 'Shaxsiy moliyani tartibga solish va barqarorlik',
    description: "Shaxsiy va biznes moliyasini ajratish, xarajatlarni yozish, qarzni yopish rejasi, favqulodda zaxira.",
    measure: "Qarz qoldig'i yoki zaxira summasi", source: "2. Shaxsiy moliyani tartibga solish va moliyaviy barqarorlik" },
  { key: 'focus-health', focus: true, area: 'health', title: 'Salomatlik, energiya va kundalik izchillik',
    description: "Shifokor ko'rigi, uyqu tartibi, muntazam ovqatlanish, mos jismoniy faollik, vazn va energiyani kuzatish.",
    measure: "Vazn (kg) va o'rtacha energiya", source: "3. Salomatlik, energiya va kundalik izchillikni yaxshilash" },
];
