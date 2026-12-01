from django.conf import settings
from django.http import Http404
from django.shortcuts import redirect
from django.views.static import serve


def frontend_page(request):
    if (settings.BASE_DIR / "frontend/dist/index.html").is_file():
        return serve(request, "index.html", settings.BASE_DIR / "frontend/dist")
    return redirect("/api/")


def frontend_asset(request, path):
    if not settings.DEBUG:
        raise Http404
    return serve(request, path, settings.BASE_DIR / "frontend/dist/assets")
