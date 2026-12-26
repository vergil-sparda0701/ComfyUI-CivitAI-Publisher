# CivitAI Publisher para ComfyUI

## Instalación
1. Descomprime `ComfyUI-CivitAI-Publisher` dentro de `ComfyUI/custom_nodes/`.
2. Reinicia ComfyUI y recarga el navegador.
3. Crea una API Key en civitai.com/user/account (Full, o con MediaWrite).
4. Pégala en Settings → CivitAI Publisher (o define la variable `CIVITAI_API_KEY`).

## Panel lateral
Icono **CivitAI** de la barra lateral. Carga imágenes recientes o añade archivos,
pulsa **Probar conexión** y después **Enviar a CivitAI** (máximo 20).
En cualquier nodo con imágenes: clic derecho → **Enviar a CivitAI Publisher**
(solo las añade a la selección).

## Nodo "CivitAI Publisher 📤" (categoría CivitAI)
Conéctalo a la salida IMAGE. `modo` viene en **desactivado**; con `borrador` o `publicar`,
**cada ejecución con imágenes nuevas crea un post**. El lote entero va en un solo post.
Las imágenes enviadas se guardan en `output/civitai/`.

## Notas
- La clave del panel de Settings se guarda sin cifrar en `user/default/comfy.settings.json`.
  No expongas ComfyUI (`--listen`) sin protección. Con `--multi-user` usa la variable de entorno.
- Los PNG llevan el prompt y el workflow. "Ocultar el prompt" lo oculta en la web,
  pero no lo borra del archivo.
- La clave se envía solo a `civitai.com` y `mcp.civitai.com`.
