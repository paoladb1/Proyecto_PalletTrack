const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const scriptPaths = [
    "componentes/datos/datos.js",
    "componentes/inicio/inicio.js",
    "componentes/productos/producto.js",
    "componentes/ubicaciones/ubicacion.js",
    "componentes/despachos/despacho.js",
    "componentes/consultas/consulta.js",
    "componentes/telemetria/telemetria.js",
    "componentes/administrador/administrador.js",
    "componentes/registro/registro.js",
    "componentes/login/login.js",
    "app.js"
];
const appSources = scriptPaths.map(scriptPath =>
    fs.readFileSync(path.join(__dirname, "..", "public", scriptPath), "utf8")
);
const valoresIniciales = {
    "orden-cliente": "",
    "estado-despacho": "todos",
    "filtro-escaner": "Todos",
    "rango-tiempo": "Últimas 24 horas",
    "consulta-tipo": "tarima"
};

class ElementMock {
    constructor(id) {
        this.id = id;
        this.value = valoresIniciales[id] || "";
        this.textContent = "";
        this.innerHTML = "";
        this.dataset = {};
        this.disabled = false;
        this.checked = false;
        this.type = id === "reg-terminos" ? "checkbox" : "text";
        this.classList = {
            add() {},
            remove() {},
            toggle() {}
        };
    }

    addEventListener() {}
    focus() {}
    reset() {}
}

function createStorage() {
    const values = new Map();
    return {
        values,
        getItem(key) {
            return values.has(key) ? values.get(key) : null;
        },
        setItem(key, value) {
            values.set(key, String(value));
        },
        removeItem(key) {
            values.delete(key);
        }
    };
}

function loadApp() {
    const elements = new Map();
    const document = {
        readyState: "loading",
        getElementById(id) {
            if (!elements.has(id)) elements.set(id, new ElementMock(id));
            return elements.get(id);
        },
        querySelector() {
            return null;
        },
        querySelectorAll() {
            return [];
        },
        addEventListener() {}
    };
    const context = {
        document,
        localStorage: createStorage(),
        sessionStorage: createStorage(),
        alert() {},
        confirm() {
            return true;
        },
        console,
        Date,
        Intl,
        Set
    };

    vm.createContext(context);
    appSources.forEach(source => vm.runInContext(source, context));

    return {
        context,
        elements,
        run(source) {
            return vm.runInContext(source, context);
        }
    };
}

test("initializes with empty catalogs when no data is stored", () => {
    const app = loadApp();
    app.run("inicializarPanel()");

    assert.equal(app.run("productos.length"), 0);
    assert.equal(app.run("ubicaciones.length"), 0);
    assert.equal(app.elements.get("productos-total").textContent, 0);
    assert.doesNotMatch(app.elements.get("productos-tabla").innerHTML, /PRO-001/);
    assert.ok(app.context.localStorage.getItem("pallettrack.productos.v1"));
});

test("saves new products and locations to localStorage", () => {
    const app = loadApp();
    app.run("inicializarPanel()");
    app.run(`
        document.getElementById("producto-sku").value = "PRO-004";
        document.getElementById("producto-nombre").value = "Producto de prueba";
        document.getElementById("producto-unidad").value = "Pieza";
        document.getElementById("producto-norte").value = "5";
        document.getElementById("producto-centro").value = "0";
        document.getElementById("producto-sur").value = "0";
        guardarProducto({
            preventDefault() {},
            currentTarget: document.getElementById("form-producto")
        });
        document.getElementById("ubicacion-codigo").value = "UBI-004";
        document.getElementById("ubicacion-zona").value = "Zona D";
        document.getElementById("ubicacion-rack").value = "Rack 05";
        document.getElementById("ubicacion-nivel").value = "Nivel 01";
        guardarUbicacion({
            preventDefault() {},
            currentTarget: document.getElementById("form-ubicacion")
        });
    `);

    assert.equal(app.run("productos.length"), 1);
    assert.equal(app.run("ubicaciones.length"), 1);
    assert.match(app.context.localStorage.getItem("pallettrack.productos.v1"), /PRO-004/);
    assert.match(app.context.localStorage.getItem("pallettrack.ubicaciones.v1"), /UBI-004/);
});

test("confirms a dispatch once, decrements stock, and records traceability", () => {
    const app = loadApp();
    app.context.localStorage.setItem("pallettrack.productos.v1", JSON.stringify([
        { sku: "SKU-TEST-001", producto: "Producto de prueba", unidad: "Pieza", norte: 1, centro: 0, sur: 0, activo: true }
    ]));
    app.context.localStorage.setItem("pallettrack.despachos.v1", JSON.stringify([
        { codigo: "PAL-TEST-001", orden: "ORDEN-TEST-001", lote: "LOTE-TEST-001", sku: "SKU-TEST-001", almacen: "norte", producto: "Producto de prueba", ubicacion: "UBI-TEST-001", estado: "Pendiente" }
    ]));
    app.run("inicializarPanel()");
    app.run(`
        document.getElementById("codigo-tarima").value = "PAL-TEST-001";
        validarTarima();
    `);

    assert.equal(app.elements.get("confirmar-despacho").disabled, false);
    app.run("confirmarDespacho()");
    assert.equal(app.run("despachos.find(item => item.codigo === 'PAL-TEST-001').estado"), "Despachada");
    assert.equal(app.run("productos.find(item => item.sku === 'SKU-TEST-001').norte"), 0);

    app.run(`
        document.getElementById("consulta-codigo").value = "PAL-TEST-001";
        consultarTrazabilidad();
        filtrarStock();
        filtrarTelemetria();
    `);
    assert.match(app.elements.get("trazabilidad-tabla").innerHTML, /Despacho/);
    assert.match(app.elements.get("stock-tabla").innerHTML, /0/);
    assert.match(app.elements.get("telemetria-tabla").innerHTML, /PAL-TEST-001/);
});
