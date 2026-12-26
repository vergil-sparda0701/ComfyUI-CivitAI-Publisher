import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const MAX_IMAGES = 20;
const selected = [];               // imágenes {filename, subfolder, type}, en orden
const fields = {};                 // los campos sobreviven al cerrar el panel
let panel, list, recent, status, sending = false;

const keyOf = (i) => `${i.type}/${i.subfolder}/${i.filename}`;
const viewUrl = (i) => api.apiURL("/view?" + new URLSearchParams(i));

function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
}

function toast(severity, detail) {
    app.extensionManager.toast.add({ severity, summary: "CivitAI Publisher", detail, life: 6000 });
}

function thumb(item, onClick, label = "") {
    const img = el("img", { src: viewUrl(item), title: item.filename });
    img.style.cssText = "width:100%;aspect-ratio:1;object-fit:cover;display:block;border-radius:6px";
    const box = el("div", { onclick: onClick }, img, el("small", { textContent: label }));
    box.style.cursor = "pointer";
    return box;
}

function renderSelection() {
    if (!list) return;
    list.replaceChildren(...selected.map((item, n) =>
        thumb(item, () => { selected.splice(n, 1); renderSelection(); }, `${n + 1} · quitar`)));
}

function add(items) {
    for (const item of items) {
        if (selected.some((s) => keyOf(s) === keyOf(item))) continue;
        if (selected.length >= MAX_IMAGES) { toast("warn", `Máximo ${MAX_IMAGES} imágenes.`); break; }
        selected.push(item);
    }
    renderSelection();
}

async function call(path, body) {
    const options = body === undefined ? {} :
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
    const response = await api.fetchApi(path, options);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
}

async function loadRecent() {
    try {
        const items = await call("/civitai_pub/recent");
        recent.replaceChildren(...items.map((item) => thumb(item, () => add([item]))));
    } catch (error) { status.textContent = `❌ ${error.message}`; }
}

async function upload(files) {
    for (const file of files) {
        const body = new FormData();
        body.append("image", file);
        body.append("subfolder", "civitai");
        const response = await api.fetchApi("/upload/image", { method: "POST", body });
        if (!response.ok) { status.textContent = `❌ No se pudo cargar ${file.name}`; continue; }
        const data = await response.json();
        add([{ filename: data.name, subfolder: data.subfolder, type: data.type }]);
    }
}

async function testConnection() {
    status.textContent = "Probando…";
    try {
        const result = await call("/civitai_pub/test", {});
        status.textContent = `${result.ok ? "✅" : "❌"} ${result.message}`;
    } catch (error) { status.textContent = `❌ ${error.message}`; }
}

async function send() {
    if (sending) return;
    if (!selected.length) { status.textContent = "Selecciona al menos una imagen."; return; }
    sending = true;
    status.textContent = `Enviando ${selected.length} imagen(es)…`;
    const sent = [...selected];
    try {
        const result = await call("/civitai_pub/publish", {
            images: sent, title: fields.title.value, detail: fields.detail.value,
            tags: fields.tags.value, version_id: Number(fields.version.value) || null,
            publish: fields.publish.checked, hide_meta: fields.hide.checked,
        });
        if (!result.ok) { status.textContent = `❌ ${result.message}`; return; }
        for (const item of sent) {
            const n = selected.indexOf(item);
            if (n >= 0) selected.splice(n, 1);
        }
        renderSelection();
        status.replaceChildren(
            fields.publish.checked ? "✅ Publicado: " : "✅ Borrador guardado: ",
            el("a", { href: result.url, target: "_blank", rel: "noopener", textContent: result.url }),
            ". CivitAI revisa las imágenes antes de mostrarlas.");
    } catch (error) {
        status.textContent = `❌ ${error.message}. Revisa tu perfil antes de reintentar.`;
    } finally { sending = false; }
}

function build() {
    const grid = (columns) => {
        const node = el("div");
        node.style.cssText = `display:grid;grid-template-columns:repeat(${columns},1fr);gap:6px`;
        return node;
    };
    const button = (text, onclick) => el("button", { type: "button", textContent: text, onclick });
    const check = (input, text) => el("label", {}, input, " " + text);

    list = grid(4);
    recent = grid(4);
    recent.style.maxHeight = "260px";
    recent.style.overflowY = "auto";
    status = el("div");
    status.style.whiteSpace = "pre-wrap";
    fields.title = el("input", { placeholder: "Título" });
    fields.detail = el("textarea", { placeholder: "Descripción", rows: 3 });
    fields.tags = el("input", { placeholder: "Etiquetas (separadas por comas)" });
    fields.version = el("input", { type: "number", min: 0, placeholder: "ID de versión del modelo (opcional)" });
    fields.publish = el("input", { type: "checkbox" });
    fields.hide = el("input", { type: "checkbox" });
    const files = el("input", { type: "file", multiple: true, accept: ".png,.jpg,.jpeg,.webp" });
    files.onchange = async () => { await upload(files.files); files.value = ""; };

    panel = el("div", {},
        button("Cargar imágenes recientes", loadRecent), recent,
        el("label", {}, "O añade otras imágenes: ", files),
        el("b", { textContent: "Selección" }), list,
        button("Quitar selección", () => { selected.length = 0; renderSelection(); }),
        fields.title, fields.detail, fields.tags, fields.version,
        check(fields.publish, "Publicar ya (sin marcar: borrador)"),
        check(fields.hide, "Ocultar el prompt a otros usuarios"),
        button("Probar conexión", testConnection), button("Enviar a CivitAI", send), status);
    panel.style.cssText = "display:flex;flex-direction:column;gap:8px;padding:10px;overflow-y:auto;height:100%";
    renderSelection();
}

function nodeImages(node) {
    return (node.imgs || []).map((img) => {
        const query = new URL(img.src, location.href).searchParams;
        return { filename: query.get("filename"), subfolder: query.get("subfolder") || "",
                 type: query.get("type") || "output" };
    }).filter((item) => item.filename);
}

app.registerExtension({
    name: "CivitaiPublisher",
    settings: [{
        id: "CivitaiPublisher.ApiKey",
        category: ["CivitAI Publisher", "Cuenta", "API Key"],
        name: "API Key de CivitAI (con permiso de escritura)",
        type: "text",
        attrs: { type: "password" },
        defaultValue: "",
    }],
    setup() {
        app.extensionManager.registerSidebarTab({
            id: "civitaiPublisher",
            icon: "pi pi-send",
            title: "CivitAI",
            tooltip: "CivitAI Publisher",
            type: "custom",
            render: (container) => {
                if (!panel) build();
                container.appendChild(panel);
            },
        });
        api.addEventListener("executed", ({ detail }) => {
            const url = detail?.output?.civitai_url?.[0];
            if (url) toast("success", `Post enviado: ${url}`);
        });
    },
    beforeRegisterNodeDef(nodeType) {
        const original = nodeType.prototype.getExtraMenuOptions;
        nodeType.prototype.getExtraMenuOptions = function (canvas, options) {
            const result = original?.apply(this, arguments);
            const images = nodeImages(this);
            if (images.length) {
                const index = this.imageIndex ?? this.overIndex ?? 0;
                const done = (items) => { add(items); toast("info", "Añadido a la selección."); };
                options.push({ content: "📤 Enviar a CivitAI Publisher",
                               callback: () => done([images[index] || images[0]]) });
                if (images.length > 1) {
                    options.push({ content: `📤 Enviar las ${images.length} a CivitAI Publisher`,
                                   callback: () => done(images) });
                }
            }
            return result;
        };
    },
});
