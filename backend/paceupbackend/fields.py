from rest_framework import serializers


class OwnedPrimaryKeyRelatedField(serializers.PrimaryKeyRelatedField):
    """Yalnızca isteği yapan kullanıcıya ait satırları kabul eden PK alanı.

    `owner_lookup`, queryset üzerinde kullanıcıya giden filtre yoludur
    (örn. Workout için 'program__user'). Başka bir kullanıcının id'si
    gönderilirse DRF standart "Invalid pk - object does not exist" hatası
    döner; satırın var olup olmadığı sızdırılmaz.
    """

    def __init__(self, owner_lookup, **kwargs):
        self.owner_lookup = owner_lookup
        super().__init__(**kwargs)

    def get_queryset(self):
        queryset = super().get_queryset()
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if user is None or not user.is_authenticated:
            return queryset.none()
        return queryset.filter(**{self.owner_lookup: user})
