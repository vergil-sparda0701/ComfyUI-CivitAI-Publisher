import json
import os

import numpy as np
from PIL import Image
from PIL.PngImagePlugin import PngInfo

import folder_paths
from comfy.cli_args import args
from comfy.utils import ProgressBar

from .civitai_pub import api
from .common import publish_paths

OFF, DRAFT, PUBLISH = "desactivado", "borrador", "publicar"


class CivitaiPublisher:
    CATEGORY = "CivitAI"
    FUNCTION = "run"
    OUTPUT_NODE = True
    RETURN_TYPES = ("IMAGE", "STRING")
    RETURN_NAMES = ("images", "url")

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "images": ("IMAGE",),
                "modo": ([OFF, DRAFT, PUBLISH], {"default": OFF}),
                "titulo": ("STRING", {"default": ""}),
                "descripcion": ("STRING", {"default": "", "multiline": True}),
                "etiquetas": ("STRING", {"default": "", "tooltip": "Separadas por comas"}),
                "id_version_modelo": ("INT", {"default": 0, "min": 0, "max": 2**31 - 1,
                                              "tooltip": "modelVersionId de la URL; 0 = ninguno"}),
                "ocultar_prompt": ("BOOLEAN", {"default": False}),
            },
            "hidden": {"prompt": "PROMPT", "extra_pnginfo": "EXTRA_PNGINFO"},
        }

    def run(self, images, modo, titulo, descripcion, etiquetas, id_version_modelo,
            ocultar_prompt, prompt=None, extra_pnginfo=None):
        sending = modo != OFF
        if sending and len(images) > api.MAX_IMAGES:
            raise api.CivitaiError(f"CivitAI admite como máximo {api.MAX_IMAGES} imágenes por post.")
        kind = "output" if sending else "temp"
        base = folder_paths.get_output_directory() if sending else folder_paths.get_temp_directory()
        folder, name, counter, subfolder, _ = folder_paths.get_save_image_path(
            "civitai/post", base, images[0].shape[1], images[0].shape[0])

        paths, shown = [], []
        for offset, tensor in enumerate(images):
            pixels = np.clip(255.0 * tensor.cpu().numpy(), 0, 255).astype(np.uint8)
            metadata = None
            if not args.disable_metadata:
                metadata = PngInfo()
                if prompt is not None:
                    metadata.add_text("prompt", json.dumps(prompt))
                for key, value in (extra_pnginfo or {}).items():
                    metadata.add_text(key, json.dumps(value))
            filename = f"{name}_{counter + offset:05}_.png"
            path = os.path.join(folder, filename)
            Image.fromarray(pixels).save(path, pnginfo=metadata, compress_level=4)
            paths.append(path)
            shown.append({"filename": filename, "subfolder": subfolder, "type": kind})

        url = ""
        if sending:
            bar = ProgressBar(100)
            url = publish_paths(paths, titulo, descripcion, etiquetas, id_version_modelo,
                                modo == PUBLISH, ocultar_prompt,
                                lambda fraction, _text: bar.update_absolute(int(fraction * 100), 100))
            bar.update_absolute(100, 100)
        return {"ui": {"images": shown, "civitai_url": [url]}, "result": (images, url)}


NODE_CLASS_MAPPINGS = {"CivitaiPublisher": CivitaiPublisher}
NODE_DISPLAY_NAME_MAPPINGS = {"CivitaiPublisher": "CivitAI Publisher 📤"}
