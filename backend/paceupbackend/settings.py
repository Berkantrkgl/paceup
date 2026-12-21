"""
Django settings for paceupbackend project.
"""

from pathlib import Path
from datetime import timedelta
import os
import dj_database_url
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(os.path.join(BASE_DIR, '.env'))


SECRET_KEY = os.environ['DJANGO_SECRET_KEY']

DEBUG = os.getenv('DJANGO_DEBUG', 'False').lower() == 'true'

ALLOWED_HOSTS = [h.strip() for h in os.getenv('DJANGO_ALLOWED_HOSTS', 'localhost,127.0.0.1').split(',') if h.strip()]

CSRF_TRUSTED_ORIGINS = [o.strip() for o in os.getenv('DJANGO_CSRF_TRUSTED_ORIGINS', '').split(',') if o.strip()]


INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',

    # Apps
    'apps.users',
    'apps.programs',
    'apps.activity',
    'apps.gamification',
    'apps.notifications',
    'apps.analytics',
    'apps.chat',

    'rest_framework',
    'rest_framework_simplejwt',

    'django_q',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'paceupbackend.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'paceupbackend.wsgi.application'


# Database
# DATABASE_URL ör: postgres://user:pass@host:5432/dbname
# Verilmezse lokalde SQLite'a düşer.
DATABASE_URL = os.getenv('DATABASE_URL')
if DATABASE_URL:
    # conn_max_age düşük tutuluyor: Aiven Developer planının connection limiti 15
    # ve bu instance'ı chatapi (LangGraph checkpointer) ile paylaşıyoruz. Uzun
    # ömürlü bağlantılar boşta dururken slot işgal edip chatapi'nin bağlantı
    # açmasını engelliyordu ("remaining connection slots are reserved...").
    DATABASES = {
        'default': dj_database_url.parse(
            DATABASE_URL,
            conn_max_age=int(os.getenv('DB_CONN_MAX_AGE', '60')),
            conn_health_checks=True,
        ),
    }
else:
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': BASE_DIR / 'db.sqlite3',
        }
    }


AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]


LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True


# Static files — whitenoise ile compress + manifest
STATIC_URL = 'static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'


# Paylaşılan cache: DRF throttle sayaçları burada. Varsayılan LocMemCache her
# gunicorn worker'ına ayrı olduğu için 2 worker'da limit fiilen 2 katıydı.
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.filebased.FileBasedCache',
        'LOCATION': os.getenv('DJANGO_CACHE_DIR', '/tmp/paceup-django-cache'),
    }
}

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': (
        'paceupbackend.authentication.RevocableJWTAuthentication',
    ),
    # Varsayılan kapalı: izin vermeyi unutan yeni bir view herkese açık olmasın.
    'DEFAULT_PERMISSION_CLASSES': (
        'rest_framework.permissions.IsAuthenticated',
    ),
    # Yalnızca throttle_scope tanımlayan view'lar (giriş/kayıt) sınırlanır.
    'DEFAULT_THROTTLE_CLASSES': (
        'rest_framework.throttling.ScopedRateThrottle',
    ),
    'DEFAULT_THROTTLE_RATES': {
        'auth': os.getenv('AUTH_THROTTLE_RATE', '10/min'),
    },
    # Caddy önde: istemci IP'si X-Forwarded-For'un son girdisi. Bu olmadan
    # bütün istekler Caddy'nin IP'sinden geliyor görünür ve limit global olur.
    'NUM_PROXIES': 1,
    'DEFAULT_RENDERER_CLASSES': (
        ('rest_framework.renderers.JSONRenderer',)
        + (('rest_framework.renderers.BrowsableAPIRenderer',) if DEBUG else ())
    ),
}


# --- JWT token ömürleri ---
# Mobil uygulama: kullanıcı bir kez login olur, logout edene kadar oturum açık
# kalmalı. ROTATE açık olduğu için her /token/refresh/ çağrısı yeni bir refresh
# token döner ve 180 günlük pencere sıfırlanır — kullanıcı düzenli kullandığı
# sürece pratikte hiç logout olmaz. Frontend, refresh response'undaki yeni
# `refresh` değerini de kaydetmek zorundadır (bkz. authContext.refreshAccessToken).
# Default'larda REFRESH_TOKEN_LIFETIME = 1 gün olduğu için kullanıcılar her gün
# tekrar login olmak zorunda kalıyordu.
SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=30),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=180),
    'ROTATE_REFRESH_TOKENS': True,
    'TOKEN_REFRESH_SERIALIZER': 'paceupbackend.authentication.RevocableTokenRefreshSerializer',
}


AUTH_USER_MODEL = 'users.User'


# --- AWS S3 ---
AWS_ACCESS_KEY_ID = os.getenv('AWS_ACCESS_KEY_ID')
AWS_SECRET_ACCESS_KEY = os.getenv('AWS_SECRET_ACCESS_KEY')
AWS_STORAGE_BUCKET_NAME = os.getenv('AWS_STORAGE_BUCKET_NAME')
AWS_S3_REGION_NAME = os.getenv('AWS_DEFAULT_REGION', 'eu-central-1')
AWS_S3_SIGNATURE_VERSION = 's3v4'
AWS_QUERYSTRING_AUTH = False

STORAGES = {
    "default": {
        "BACKEND": "custom_storages.MediaStorage",
    },
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
    },
}

AWS_S3_CUSTOM_DOMAIN = f'{AWS_STORAGE_BUCKET_NAME}.s3.amazonaws.com'
MEDIA_URL = f'https://{AWS_S3_CUSTOM_DOMAIN}/media/'


# --- RevenueCat ---
REVENUECAT_SECRET_KEY = os.getenv('REVENUECAT_SECRET_KEY', '')
REVENUECAT_PROJECT_ID = os.getenv('REVENUECAT_PROJECT_ID', '')
REVENUECAT_WEBHOOK_AUTH = os.getenv('REVENUECAT_WEBHOOK_AUTH', '')


# --- Logging ---
# Default Django config sadece django.* logger'ını handler'a bağlar; apps.* INFO satırları
# CloudWatch'a düşmez. Root'u INFO'ya çekip apps.notifications'ı explicit tanımlıyoruz.
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'simple': {
            'format': '[{levelname}] {name}: {message}',
            'style': '{',
        },
    },
    'handlers': {
        'console': {
            'class': 'logging.StreamHandler',
            'formatter': 'simple',
        },
    },
    'root': {
        'handlers': ['console'],
        'level': 'INFO',
    },
    'loggers': {
        'apps': {
            'handlers': ['console'],
            'level': 'INFO',
            'propagate': False,
        },
        'django': {
            'handlers': ['console'],
            'level': 'INFO',
            'propagate': False,
        },
    },
}


# --- Django Q2 ---
Q_CLUSTER = {
    'name': 'paceup',
    # ORM broker olduğu için her worker kendi DB bağlantısını tutuyor.
    # Aiven'ın 15 slotluk limitinde 1 worker yeterli (cron yükü düşük).
    'workers': int(os.getenv('Q_WORKERS', '1')),
    'recycle': 500,
    'timeout': 60,
    'retry': 120,
    'compress': True,
    'save_limit': 250,
    'queue_limit': 500,
    'cpu_affinity': 1,
    'label': 'Django Q',
    'orm': 'default',
}


# --- Production hardening ---
if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True


# Pacer sohbet geçmişi (apps.chat): son mesajdan bu kadar gün sonra silinir.
CHAT_HISTORY_RETENTION_DAYS = int(os.getenv("CHAT_HISTORY_RETENTION_DAYS", "180"))
