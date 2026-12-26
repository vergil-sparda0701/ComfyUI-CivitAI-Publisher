"""Cliente mínimo de CivitAI: subida por REST y creación de posts por el MCP oficial."""
import json

import requests
from PIL import Image

SITE = "https://civitai.com"
MCP_URL = "https://mcp.civitai.com/mcp"
MIME = {"PNG": "image/png", "JPEG": "image/jpeg", "WEBP": "image/webp"}
MAX_IMAGES = 20


class CivitaiError(Exception):
    pass


def _check(response, step):
    if response.ok:
        return response
    hint = {401: " Revisa tu API Key.",
            403: " La clave necesita permiso de escritura (MediaWrite o Full).",
            429: " Demasiadas peticiones; espera un momento."}.get(response.status_code, "")
    raise CivitaiError(f"{step}: HTTP {response.status_code}.{hint} {response.text[:300]}")


def _call_tool(key, name, arguments, timeout=180):
    response = requests.post(
        MCP_URL,
        headers={"Authorization": f"Bearer {key}",
                 "Accept": "application/json, text/event-stream"},
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/call",
              "params": {"name": name, "arguments": arguments}},
        timeout=timeout,
    )
    _check(response, name)
    response.encoding = "utf-8"
    body = response.text
    if "text/event-stream" in response.headers.get("content-type", ""):
        messages = [json.loads(line[5:]) for line in body.splitlines()
                    if line.startswith("data:")]
        message = next((m for m in messages if m.get("id") == 1), None)
    else:
        message = json.loads(body)
    if not message:
        raise CivitaiError(f"{name}: respuesta vacía del servidor")
    if "error" in message:
        raise CivitaiError(f"{name}: {message['error'].get('message')}")
    result = message["result"]
    data = result.get("structuredContent") or {}
    if result.get("isError") or data.get("ok") is False:
        text = " ".join(c.get("text", "") for c in result.get("content", []))
        raise CivitaiError(f"{name}: {data.get('error') or text}")
    return data


def whoami(key):
    return _call_tool(key, "whoami", {}, timeout=30)


def upload_image(key, path):
    """Sube el archivo sin recodificarlo, para conservar los metadatos de generación."""
    with Image.open(path) as image:
        content_type = MIME.get(image.format)
        width, height = image.size
    if not content_type:
        raise CivitaiError(f"Formato no admitido: {path} (usa PNG, JPG o WEBP)")
    presign = _check(requests.post(
        f"{SITE}/api/v1/image-upload",
        headers={"Authorization": f"Bearer {key}"},
        json={"contentType": content_type},
        timeout=30,
    ), "Preparar subida").json()
    with open(path, "rb") as handle:
        # URL prefirmada: aquí NO se envía la API Key.
        _check(requests.put(presign["uploadURL"], data=handle,
                            headers={"Content-Type": content_type}, timeout=600),
               "Subir imagen")
    return {"uuid": presign["id"], "width": width, "height": height}


def create_post(key, paths, title="", detail="", tags=(), model_version_id=None,
                publish=False, hide_meta=False, progress=None):
    if not paths:
        raise CivitaiError("Selecciona al menos una imagen.")
    if len(paths) > MAX_IMAGES:
        raise CivitaiError(f"CivitAI admite como máximo {MAX_IMAGES} imágenes por post.")
    images = []
    for number, path in enumerate(paths):
        if progress is not None:
            progress(number / (len(paths) + 1), f"Subiendo {number + 1} de {len(paths)}")
        image = upload_image(key, path)
        if hide_meta:
            image["hideMeta"] = True
        images.append(image)
    arguments = {"images": images, "publish": bool(publish)}
    if title:
        arguments["title"] = title
    if detail:
        arguments["detail"] = detail
    if tags:
        arguments["tags"] = list(tags)
    if model_version_id:
        arguments["modelVersionId"] = int(model_version_id)
    if progress is not None:
        progress(len(paths) / (len(paths) + 1), "Creando el post")
    return _call_tool(key, "create_post", arguments)
