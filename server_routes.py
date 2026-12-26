"""Rutas que usa el panel lateral (equivalen a la pestaña de Forge)."""
import asyncio
import os

from aiohttp import web

import folder_paths
from server import PromptServer

from .civitai_pub import api
from .common import api_key, publish_paths

EXTENSIONS = (".png", ".jpg", ".jpeg", ".webp")
RECENT_LIMIT = 60
routes = PromptServer.instance.routes


def resolve(item):
    """Convierte {filename, subfolder, type} en una ruta, sin salir de las carpetas de ComfyUI."""
    if item.get("type") not in ("output", "input", "temp"):
        raise api.CivitaiError("Tipo de carpeta no válido.")
    base = os.path.abspath(folder_paths.get_directory_by_type(item["type"]))
    path = os.path.abspath(os.path.join(base, item.get("subfolder") or "", item.get("filename") or ""))
    if (os.path.commonpath((base, path)) != base or not path.lower().endswith(EXTENSIONS)
            or not os.path.isfile(path)):
        raise api.CivitaiError(f"No encontré el archivo: {item.get('filename')}")
    return path


def recent_images():
    base = folder_paths.get_output_directory()
    found = [os.path.join(root, name) for root, _, files in os.walk(base)
             for name in files if name.lower().endswith(EXTENSIONS)]
    items = []
    for path in sorted(found, key=os.path.getmtime, reverse=True)[:RECENT_LIMIT]:
        subfolder = os.path.relpath(os.path.dirname(path), base).replace(os.sep, "/")
        items.append({"filename": os.path.basename(path), "type": "output",
                      "subfolder": "" if subfolder == "." else subfolder})
    return items


@routes.get("/civitai_pub/recent")
async def recent(_request):
    return web.json_response(await asyncio.to_thread(recent_images))


@routes.post("/civitai_pub/test")
async def test(_request):
    try:
        user = await asyncio.to_thread(lambda: api.whoami(api_key()))
    except Exception as error:
        return web.json_response({"ok": False, "message": str(error)})
    message = f"Conectado como {user.get('username')}."
    if user.get("isOnboarded") is False:
        message += " Completa el registro de tu cuenta en civitai.com antes de publicar."
    if user.get("muted"):
        message += " Tu cuenta está silenciada y no puede publicar."
    return web.json_response({"ok": True, "message": message})


@routes.post("/civitai_pub/publish")
async def publish(request):
    # Exigir JSON evita que un formulario de otra web dispare publicaciones.
    if request.content_type != "application/json":
        return web.json_response({"ok": False, "message": "Petición no válida."}, status=415)
    try:
        data = await request.json()
        paths = [resolve(item) for item in data.get("images", [])]
        url = await asyncio.to_thread(
            publish_paths, paths, data.get("title"), data.get("detail"), data.get("tags"),
            data.get("version_id"), bool(data.get("publish")), bool(data.get("hide_meta")))
    except Exception as error:
        return web.json_response({"ok": False, "message": str(error)})
    return web.json_response({"ok": True, "url": url})
