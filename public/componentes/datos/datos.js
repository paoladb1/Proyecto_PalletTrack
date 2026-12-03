const clavesPanel = {
    productos: "pallettrack.productos.v1",
    ubicaciones: "pallettrack.ubicaciones.v1",
    despachos: "pallettrack.despachos.v1",
    movimientos: "pallettrack.movimientos.v1",
    telemetria: "pallettrack.telemetria.v1"
};

const datosInicialesPanel = {
    productos: [],
    ubicaciones: [],
    despachos: [],
    movimientos: [],
    telemetria: []
};

let productos = [];
let ubicaciones = [];
let despachos = [];
let movimientos = [];
let eventosTelemetria = [];
let tarimaValidada = null;



function leerListaGuardada(clave, datosIniciales) {
    const guardado = localStorage.getItem(clave);
    if (guardado === null) {
        const copia = JSON.parse(JSON.stringify(datosIniciales));
        localStorage.setItem(clave, JSON.stringify(copia));
        return copia;
    }

    const datos = JSON.parse(guardado);
    if (!Array.isArray(datos)) {
        throw new Error("Los datos guardados en " + clave + " no tienen el formato esperado.");
    }
    return datos;
}

function guardarLista(clave, datos) {
    localStorage.setItem(clave, JSON.stringify(datos));
}

function limpiarDatosDeDemostracion() {
    const productosDeEjemplo = new Set(["PRO-001", "PRO-002", "PRO-003"]);
    const ubicacionesDeEjemplo = new Set(["UBI-001", "UBI-002", "UBI-003"]);
    const tarimasDeEjemplo = new Set(["PAL-2026-001", "PAL-2026-002", "PAL-2026-003"]);
    const limpiar = (clave, esEjemplo) => {
        const guardado = localStorage.getItem(clave);
        if (guardado === null) return;
        const datos = JSON.parse(guardado);
        if (Array.isArray(datos)) localStorage.setItem(clave, JSON.stringify(datos.filter(item => !esEjemplo(item))));
    };
    limpiar(clavesPanel.productos, item => productosDeEjemplo.has(item.sku));
    limpiar(clavesPanel.ubicaciones, item => ubicacionesDeEjemplo.has(item.codigo));
    limpiar(clavesPanel.despachos, item => tarimasDeEjemplo.has(item.codigo));
    limpiar(clavesPanel.movimientos, item => tarimasDeEjemplo.has(item.tarima));
    limpiar(clavesPanel.telemetria, item => tarimasDeEjemplo.has(item.tarima));
}

function inicializarDatosPanel() {
    limpiarDatosDeDemostracion();
    productos = leerListaGuardada(clavesPanel.productos, datosInicialesPanel.productos);
    ubicaciones = leerListaGuardada(clavesPanel.ubicaciones, datosInicialesPanel.ubicaciones);
    despachos = leerListaGuardada(clavesPanel.despachos, datosInicialesPanel.despachos);
    movimientos = leerListaGuardada(clavesPanel.movimientos, datosInicialesPanel.movimientos);
    eventosTelemetria = leerListaGuardada(clavesPanel.telemetria, datosInicialesPanel.telemetria);
}

function guardarDatosProductos() {
    guardarLista(clavesPanel.productos, productos);
}

function guardarDatosUbicaciones() {
    guardarLista(clavesPanel.ubicaciones, ubicaciones);
}

function guardarDatosDespachos() {
    guardarLista(clavesPanel.despachos, despachos);
}

function escaparHTML(valor) {
    return String(valor === null || valor === undefined ? "" : valor)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatearFecha(fecha) {
    return new Intl.DateTimeFormat("es-MX", {
        dateStyle: "short",
        timeStyle: "short"
    }).format(new Date(fecha));
}

function totalProducto(producto) {
    return Number(producto.norte || 0) + Number(producto.centro || 0) + Number(producto.sur || 0);
}
