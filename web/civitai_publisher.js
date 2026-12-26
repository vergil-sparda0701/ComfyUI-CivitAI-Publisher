import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const MAX_IMAGES = 20;
const selected = [];               // imágenes {filename, subfolder, type}, en orden
const fields = {};                 // los campos sobreviven al cerrar el panel
let panel, list, recent, status, count, clearButton, sendButton, sending = false;

document.head.append(Object.assign(document.createElement("link"), {
    rel: "stylesheet", href: new URL("./civitai_publisher.css", import.meta.url).href,
}));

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

const icon = (name) => el("i", { className: `pi pi-${name}`, ariaHidden: "true" });

function button(text, iconName, onclick, variant = "") {
    return el("button", { type: "button", className: `cvp-btn ${variant}`, onclick },
              icon(iconName), el("span", { textContent: text }));
}

function setStatus(kind, ...content) {
    status.dataset.kind = kind;
    status.replaceChildren(...content);
}

function thumb(item, onClick) {
    const img = el("img", { src: viewUrl(item), alt: item.filename, loading: "lazy" });
    return el("button", { type: "button", className: "cvp-thumb", title: item.filename, onclick: onClick }, img);
}

// Marca en "recientes" las imágenes ya elegidas, con su posición en el post.
function markRecent() {
    for (const node of recent.querySelectorAll(".cvp-thumb")) {
        const n = selected.findIndex((s) => keyOf(s) === node.dataset.key);
        node.setAttribute("aria-pressed", String(n >= 0));
        node.querySelector(".cvp-badge").textContent = n >= 0 ? n + 1 : "";
    }
}

function renderSelection() {
    if (!list) return;
    list.replaceChildren(...selected.map((item, n) => {
        const node = thumb(item, () => { selected.splice(n, 1); renderSelection(); });
        node.ariaLabel = `Quitar ${item.filename}`;
        node.append(el("span", { className: "cvp-badge", textContent: n + 1 }),
                    el("span", { className: "cvp-remove" }, icon("times")));
        return node;
    }));
    if (!selected.length) {
        list.append(el("div", { className: "cvp-empty", textContent: "Elige imágenes recientes o añade archivos." }));
    }
    count.textContent = `${selected.length}/${MAX_IMAGES}`;
    clearButton.disabled = !selected.length;
    markRecent();
}

function toggle(item) {
    const n = selected.findIndex((s) => keyOf(s) === keyOf(item));
    if (n < 0) return add([item]);
    selected.splice(n, 1);
    renderSelection();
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
        recent.replaceChildren(...items.map((item) => {
            const node = thumb(item, () => toggle(item));
            node.dataset.key = keyOf(item);
            node.append(el("span", { className: "cvp-badge" }));
            return node;
        }));
        if (!items.length) recent.append(el("div", { className: "cvp-empty", textContent: "Aún no hay imágenes en output." }));
        markRecent();
    } catch (error) { setStatus("error", error.message); }
}

async function upload(files) {
    for (const file of files) {
        const body = new FormData();
        body.append("image", file);
        body.append("subfolder", "civitai");
        const response = await api.fetchApi("/upload/image", { method: "POST", body });
        if (!response.ok) { setStatus("error", `No se pudo cargar ${file.name}`); continue; }
        const data = await response.json();
        add([{ filename: data.name, subfolder: data.subfolder, type: data.type }]);
    }
}

async function testConnection() {
    setStatus("", "Probando…");
    try {
        const result = await call("/civitai_pub/test", {});
        setStatus(result.ok ? "ok" : "error", result.message);
    } catch (error) { setStatus("error", error.message); }
}

async function send() {
    if (sending) return;
    if (!selected.length) { setStatus("error", "Selecciona al menos una imagen."); return; }
    sending = true;
    sendButton.disabled = true;
    sendButton.querySelector("i").className = "pi pi-spin pi-spinner";
    setStatus("", `Enviando ${selected.length} imagen(es)…`);
    const sent = [...selected];
    try {
        const result = await call("/civitai_pub/publish", {
            images: sent, title: fields.title.value, detail: fields.detail.value,
            tags: fields.tags.value, version_id: Number(fields.version.value) || null,
            publish: fields.publish.checked, hide_meta: fields.hide.checked,
        });
        if (!result.ok) { setStatus("error", result.message); return; }
        for (const item of sent) {
            const n = selected.indexOf(item);
            if (n >= 0) selected.splice(n, 1);
        }
        renderSelection();
        setStatus("ok",
            fields.publish.checked ? "Publicado: " : "Borrador guardado: ",
            el("a", { href: result.url, target: "_blank", rel: "noopener", textContent: result.url }),
            ". CivitAI revisa las imágenes antes de mostrarlas.");
    } catch (error) {
        setStatus("error", `${error.message}. Revisa tu perfil antes de reintentar.`);
    } finally {
        sending = false;
        sendButton.disabled = false;
        sendButton.querySelector("i").className = "pi pi-send";
    }
}

function build() {
    const field = (label, input) => el("label", { className: "cvp-field" }, el("span", { textContent: label }), input);
    const toggleRow = (input, title, hint) => el("label", { className: "cvp-switch" },
        el("span", {}, title, el("small", { textContent: hint })), input);
    const head = (title, action) => el("div", { className: "cvp-head" }, title, action);
    const section = (...children) => el("section", { className: "cvp-section" }, ...children);

    list = el("div", { className: "cvp-grid" });
    recent = el("div", { className: "cvp-grid cvp-recent" });
    status = el("div", { className: "cvp-status", role: "status" });
    count = el("span", { className: "cvp-count" });
    clearButton = button("Quitar todas", "trash", () => { selected.length = 0; renderSelection(); }, "cvp-link cvp-danger");
    sendButton = button("Enviar a CivitAI", "send", send, "cvp-primary");

    fields.title = el("input", { placeholder: "Ponle un título a tu post" });
    fields.detail = el("textarea", { placeholder: "Cuenta algo sobre las imágenes", rows: 3 });
    fields.tags = el("input", { placeholder: "anime, retrato, fantasía" });
    fields.version = el("input", { type: "number", min: 0, placeholder: "Opcional" });
    fields.publish = el("input", { type: "checkbox" });
    fields.hide = el("input", { type: "checkbox" });

    const files = el("input", { type: "file", multiple: true, accept: ".png,.jpg,.jpeg,.webp" });
    files.onchange = async () => { await upload(files.files); files.value = ""; };
    const drop = el("label", { className: "cvp-drop" }, icon("cloud-upload"),
        el("span", { textContent: "Arrastra imágenes o haz clic" }),
        el("small", { textContent: "PNG, JPG o WEBP" }), files);
    drop.ondragover = (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.add("cvp-over"); };
    drop.ondragleave = () => drop.classList.remove("cvp-over");
    drop.ondrop = async (e) => {
        e.preventDefault();
        e.stopPropagation();   // que ComfyUI no intente abrirlas como workflow
        drop.classList.remove("cvp-over");
        await upload([...e.dataTransfer.files].filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name)));
    };

    const body = el("div", { className: "cvp-body" },
        section(button("Cargar imágenes recientes", "refresh", loadRecent), recent, drop),
        section(head(el("h3", {}, "Selección", count), clearButton), list),
        section(
            field("Título", fields.title),
            field("Descripción", fields.detail),
            field("Etiquetas (separadas por comas)", fields.tags),
            field("ID de versión del modelo", fields.version),
            toggleRow(fields.publish, "Publicar ya", "Si está apagado, se guarda como borrador"),
            toggleRow(fields.hide, "Ocultar el prompt", "Otros usuarios no lo verán en la web")));

    panel = el("div", { className: "cvp" }, body,
        el("div", { className: "cvp-foot" }, status, sendButton,
            button("Probar conexión", "bolt", testConnection)));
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
