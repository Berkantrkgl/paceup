from rest_framework import serializers
from rest_framework.validators import UniqueValidator
from apps.programs.models import Workout
from paceupbackend.fields import OwnedPrimaryKeyRelatedField
from .models import WorkoutResult

class WorkoutResultSerializer(serializers.ModelSerializer):
    pace_display = serializers.ReadOnlyField()
    workout = OwnedPrimaryKeyRelatedField(
        owner_lookup='program__user',
        queryset=Workout.objects.all(),
        allow_null=True,
        required=False,
        # Açık tanım ModelSerializer'ın OneToOne için eklediği validator'ı düşürür;
        # yoksa aynı antrenmana ikinci sonuç 400 yerine IntegrityError (500) olur.
        validators=[UniqueValidator(queryset=WorkoutResult.objects.all())],
    )
    
    class Meta:
        model = WorkoutResult
        fields = '__all__'
        read_only_fields = ['user', 'actual_pace_seconds', 'calories_burned']