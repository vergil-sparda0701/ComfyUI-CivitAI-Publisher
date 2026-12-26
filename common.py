"""Utilidades compartidas por el nodo y el panel."""
import json
import os

import folder_paths

from .civitai_pub import api

SETTING_ID = "CivitaiPublisher.ApiKey"


def api_key():
    """La clave nunca es un widget del nodo: acabaría dentro del workflow y de los PNG."""
    key = ""
    path = os.path.join(folder_paths.get_user_directory(), "default", "comfy.settings.json")
    try:
        with open(path, encoding="utf-8") as handle:
            key = json.load(handle).get(SETTING_ID) or ""
    except (OSError, ValueError):
        pass
    key = (key or os.environ.get("CIVITAI_API_KEY", "")).strip()
    if not key:
        raise api.CivitaiError("Falta la API Key: Settings → CivitAI Publisher, o variable CIVITAI_API_KEY.")
    return key


def publish_paths(paths, title, detail, tags, version_id, publish, hide_meta, progress=None):
    tag_list = [t.strip() for t in (tags or "").split(",") if t.strip()]
    try:
        result = api.create_post(
            api_key(), paths, (title or "").strip(), (detail or "").strip(), tag_list,
            int(version_id) if version_id else None, publish, hide_meta, progress)
    except Exception as error:
        raise api.CivitaiError(
            f"{error}\nSi el error ocurrió al crear el post, revisa tu perfil antes de "
            "reintentar para no duplicarlo.") from error
    return result.get("url") or f"{api.SITE}/posts/{result.get('id')}"
