# AB çıkarım profilleri: istekler yalnızca AWS'nin AB bölgelerinde işlenir
# (gizlilik politikası buna göre yazılı). global.* ~%10 ucuz ama AB dışına çıkar.
# DİKKAT: Bedrock "Legacy" bir modele, hesap onu son 30 gün kullanmadıysa erişimi
# keser — Sonnet 4.5 böyle sessizce kapandı ve plan üretimi düştü.
SONNET_46 = 'eu.anthropic.claude-sonnet-4-6'
HAIKU_45 = 'eu.anthropic.claude-haiku-4-5-20251001-v1:0'
NOVA_LITE_2 = "eu.amazon.nova-2-lite-v1:0"

BEDROCK_REGION = "eu-central-1"

from botocore.config import Config

# botocore varsayılanı: 60 sn okuma zaman aşımı ve 5 deneme (legacy). Uzun bir plan 60 sn'yi
# geçince her deneme baştan üretilip yeniden ücretleniyor, kullanıcı ~5 dk bekleyip hata görüyordu.
CHAT_CLIENT_CONFIG = Config(
    connect_timeout=10, read_timeout=90, retries={"max_attempts": 3, "mode": "standard"}
)
PLANNER_CLIENT_CONFIG = Config(
    connect_timeout=10, read_timeout=300, retries={"max_attempts": 2, "mode": "standard"}
)
