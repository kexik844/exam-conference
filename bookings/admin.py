from django.contrib import admin

from .models import Booking, Review, Room


admin.site.site_header = "Конференции.РФ"
admin.site.site_title = "Конференции.РФ"
admin.site.index_title = "Управление бронированиями"


@admin.register(Room)
class RoomAdmin(admin.ModelAdmin):
    list_display = ("name", "room_type", "capacity", "is_active")
    list_filter = ("room_type", "is_active")
    search_fields = ("name",)


@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = ("id", "room", "user", "start_at", "payment_method", "status")
    list_filter = ("status", "payment_method", "room__room_type", "start_at")
    search_fields = ("room__name", "user__username", "user__email")
    list_select_related = ("room", "user")
    list_editable = ("status",)


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    list_display = ("id", "booking", "author", "rating")
    list_filter = ("rating",)
    search_fields = ("text", "author__username", "booking__room__name")
    list_select_related = ("booking__room", "author")
