from django.contrib import admin

from .models import Booking, BookingStatusHistory, Review, Room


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
    list_display = ("id", "room", "user", "start_at", "duration", "payment_method", "status")
    list_filter = ("status", "payment_method", "room__room_type", "start_at")
    search_fields = ("room__name", "user__username", "user__email")
    list_select_related = ("room", "user")
    readonly_fields = ("status",)

    def has_add_permission(self, request):
        return False


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    list_display = ("id", "booking", "author", "rating")
    list_filter = ("rating",)
    search_fields = ("text", "author__username", "booking__room__name")
    list_select_related = ("booking__room", "author")


@admin.register(BookingStatusHistory)
class BookingStatusHistoryAdmin(admin.ModelAdmin):
    list_display = ("booking", "old_status", "new_status", "changed_by", "changed_at")
    list_select_related = ("booking", "changed_by")
    readonly_fields = ("booking", "old_status", "new_status", "changed_by", "changed_at")

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
