import os
import uuid

from rest_framework import serializers
from .models import User

TOKEN_LIMIT_FREE = 50000


class UserSerializer(serializers.ModelSerializer):
    # Yalnızca kayıtta kullanılır. Eskiden alan hiç yoktu: uygulamanın gönderdiği
    # şifre sessizce düşüyor, e-postayla kayıt olan kullanıcı bir daha giriş
    # yapamıyordu. Yayındaki uygulama her 400'ü "bu e-posta kayıtlı olabilir"
    # diye gösterdiği için kural bilerek gevşek (min 6).
    password = serializers.CharField(
        write_only=True, required=False, min_length=6, max_length=128,
        trim_whitespace=False, style={'input_type': 'password'},
    )
    pace_display = serializers.ReadOnlyField()
    remaining_reschedules = serializers.SerializerMethodField()
    active_program_id = serializers.SerializerMethodField()
    remaining_tokens = serializers.SerializerMethodField()
    can_use_chat = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            # Identity
            'id', 'email', 'password', 'username', 'first_name', 'last_name', 'phone',
            'profile_image', 'date_of_birth', 'gender', 'is_onboarded',
            'tour_home', 'tour_calendar', 'tour_plans', 'tour_profile',
            # Physical
            'weight', 'height',
            # Running
            'max_runned_distance', 'current_pace', 'pace_display',
            'preferred_running_days',
            # Stats
            'total_workouts', 'total_distance', 'total_time',
            'current_streak', 'longest_streak',
            # Notifications
            'push_token', 'timezone', 'preferred_reminder_time',
            'notification_workout_reminder', 'notification_weekly_report',
            'notification_achievements', 'notification_plan_updates',
            # SaaS
            'is_premium', 'premium_type', 'premium_expires_at', 'premium_will_renew',
            'total_tokens_used',
            # Computed
            'remaining_reschedules',
            'active_program_id',
            'remaining_tokens',
            'can_use_chat',
        ]
        read_only_fields = [
            'username',
            'total_workouts', 'total_distance', 'total_time',
            'current_streak', 'longest_streak',
            'total_tokens_used',
            'remaining_reschedules', 'active_program_id',
            'remaining_tokens', 'can_use_chat',
            'is_premium', 'premium_type', 'premium_expires_at', 'premium_will_renew',
        ]

    MAX_PROFILE_IMAGE_BYTES = 5 * 1024 * 1024
    ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}

    def validate_profile_image(self, value):
        if value is None:
            return value
        if value.size > self.MAX_PROFILE_IMAGE_BYTES:
            raise serializers.ValidationError("Fotoğraf en fazla 5 MB olabilir.")
        ext = os.path.splitext(value.name)[1].lower()
        if ext not in self.ALLOWED_IMAGE_EXTS:
            raise serializers.ValidationError("Desteklenmeyen dosya türü.")
        # Bucket herkese açık okunuyor: orijinal dosya adı (çoğu zaman kişisel
        # bilgi içerir, tahmin edilebilir) yerine rastgele ad.
        value.name = f"{uuid.uuid4().hex}{ext}"
        return value

    def validate(self, attrs):
        if self.instance is None and not attrs.get('password'):
            raise serializers.ValidationError({'password': 'Şifre zorunlu.'})
        if self.instance is not None and 'email' in attrs and attrs['email'] != self.instance.email:
            # E-posta değişimi kapalı: Google/Apple girişi hesabı e-postayla
            # eşleştirdiği için, başkasının adresine geçmek o kişinin ilk sosyal
            # girişinde hesabını ele geçirmek demek. Uygulama bu alanı göndermiyor.
            raise serializers.ValidationError({'email': 'E-posta adresi değiştirilemez.'})
        return attrs

    def create(self, validated_data):
        password = validated_data.pop('password')
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        return user

    def update(self, instance, validated_data):
        # Şifre /users/me üzerinden değişmez (eski şifre sorulmadan değişim,
        # çalınmış bir access token'ı kalıcı erişime çevirir).
        validated_data.pop('password', None)
        old_image = instance.profile_image if 'profile_image' in validated_data else None
        old_name = old_image.name if old_image else None
        user = super().update(instance, validated_data)
        if old_name and old_name != (user.profile_image.name if user.profile_image else None):
            try:
                old_image.storage.delete(old_name)  # eski fotoğraf S3'te birikmesin
            except Exception:
                pass
        return user

    def to_representation(self, instance):
        instance.check_premium_status()
        return super().to_representation(instance)

    def get_remaining_reschedules(self, obj):
        return obj.get_remaining_reschedules()

    def get_active_program_id(self, obj):
        active_program = obj.programs.filter(status='active').first()
        return str(active_program.id) if active_program else None

    def get_remaining_tokens(self, obj):
        if obj.is_premium:
            return None
        return max(0, TOKEN_LIMIT_FREE - (obj.total_tokens_used or 0))

    def get_can_use_chat(self, obj):
        if obj.is_premium:
            return True
        return (obj.total_tokens_used or 0) < TOKEN_LIMIT_FREE