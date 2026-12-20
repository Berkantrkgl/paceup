# PaceUp logo kılavuzu

## 1. Logo

**Fikir:** Atletizmde yarışçının önünde tempoyu tutan koşucuya *tavşan* denir. PaceUp'ın koçu Pacer
tam olarak bu işi yapar. Logo bir tavşan: kafa bir daire, kulaklar hızla geriye yatmış iki çubuk.

| Sürüm | Ne zaman | Dosya |
|---|---|---|
| Sembol | Uygulama ikonu, avatar, spinner, küçük alanlar | `svg/symbol-*.svg` |
| Küçük boy sembol | 24 px ve altı (favicon, buton içi) | `svg/symbol-small-*.svg` |
| Yatay yerleşim | Varsayılan: web, App Store görselleri, sunum | `svg/horizontal-*.svg` |
| Dikey yerleşim | Kare ya da dar alanlar | `svg/stacked-*.svg` |
| Kelime markası | Sembol zaten yakındaysa | `svg/wordmark-*.svg` |
| Uygulama ikonu | iOS (turuncu) / koyu alternatif | `svg/app-icon*.svg`, `png/app-icon-1024.png` |

Bütün dosyalar `build_logo.py` ile geometriden üretilir; elle düzenlenmez. Değişiklik: sabitleri
değiştir → `python3 brand/build_logo.py`. Betik `mobile/src/components/ui/hareMark.ts`'i de yazar
(spinner ve avatar bu path'i kullanır).

## 2. Boşluk

Logonun çevresinde her yönde en az **1 K** boş alan bırak. K = kulak kalınlığı (sembolün
yaklaşık 1/7'si). Boşluk logoyla birlikte ölçeklenir.

## 3. En küçük boy

| Sürüm | Ekran |
|---|---|
| Yatay yerleşim | 96 px genişlik |
| Sembol | 32 px; altında küçük boy kesimini kullan (16 px'e kadar) |
| Kelime markası | 64 px genişlik |

## 4. Renk

| Ad | HEX | RGB | CMYK (yaklaşık) | Kod |
|---|---|---|---|---|
| Pace turuncusu | `#FF4501` | 255 69 1 | 0 80 100 0 | `tokens.ts → accent` |
| Karbon | `#0D0D0D` | 13 13 13 | 0 0 0 95 | `tokens.ts → background` |
| Kağıt | `#F5F5F5` | 245 245 245 | 0 0 0 4 | `tokens.ts → text.primary` |

En yakın Pantone: **1655 C** (baskı öncesi prova ile doğrulanmalı).

Kontrast: turuncu karbon üstünde 5.6:1, beyaz turuncu üstünde 3.4:1 (grafik için yeterli; turuncu
üstüne küçük metin yazma).

**Onaylı eşleşmeler:** turuncu sembol + kağıt kelime, karbon zeminde (uygulamanın kendisi) ·
turuncu sembol + karbon kelime, açık zeminde · beyaz, turuncu zeminde (uygulama ikonu) · tek renk
siyah ya da beyaz.

## 5. Yazı

Kelime markası özel çizildi (geometrik, yuvarlak uçlu küçük harf); bir fontla yazılarak yeniden
üretilmez. Uygulama arayüzü SF Pro (iOS sistem fontu) kullanır.

## 6. Hareket

Spinner (`PaceSpinner`) logonun kendisidir: tavşan yerinde zıplar (≈0,7 sn döngü, inişte hafif
ezilme). "Hareketi azalt" açıkken zıplamaz, yalnızca soluklaşıp parlar. Açılış ekranında native
splash'teki tavşanla aynı boyda (120 pt) durur, uygulama hazırlanırken zıplamaya başlar.

## 7. Yapma

Uzatma ya da basıklaştırma · kulak açısını ya da sayısını değiştirme · göz deliğini doldurma ·
paletin dışında renk · gölge, kontur, gradyan · yerleşimdeki parçaların boyunu ya da aralığını
değiştirme · kalabalık fotoğrafın üstüne kapsayıcısız koyma · "paceup"ı bir fontla yazma.

## Notlar

- Marka tescil araştırması yapılmadı; kullanıma almadan önce profesyonel bir arama önerilir
  (tavşan figürü yaygın bir motif).
- Basılı iş için PDF/EPS mastırı yok; gerekirse SVG'ler bir vektör programından dışa aktarılır.
