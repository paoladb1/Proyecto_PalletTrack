const assert = require("node:assert/strict");
const { test } = require("node:test");
const express = require("express");

const companyId = "company-test";
const stored = {
    consulta_stock: [],
    consulta_movimientos: [],
    consulta_busquedas: []
};

function collection(name) {
    return {
        createIndex: async () => `${name}_index`,
        bulkWrite: async operations => {
            for (const operation of operations) {
                const { filter, update } = operation.updateOne;
                const index = stored[name].findIndex(document =>
                    document.company_id === filter.company_id
                    && (filter.sku ? document.sku === filter.sku : document.movimiento_id === filter.movimiento_id));
                if (index >= 0) Object.assign(stored[name][index], update.$set);
                else stored[name].push(update.$set);
            }
        },
        deleteMany: async filter => {
            stored[name] = stored[name].filter(document =>
                document.company_id !== filter.company_id || document.sync_id === filter.sync_id.$ne);
        },
        insertOne: async document => { stored[name].push(document); }
    };
}

const fakeDatabase = { collection };
const mongoPath = require.resolve("../mongo-storage");
const originalMongo = require.cache[mongoPath];
require.cache[mongoPath] = {
    id: mongoPath,
    filename: mongoPath,
    loaded: true,
    exports: { getMongoDatabase: async () => fakeDatabase, checkMongoConnection: async () => {} }
};

const supabasePath = require.resolve("@supabase/supabase-js");
const originalSupabase = require.cache[supabasePath];
const productRow = {
    sku: "SKU-1",
    nombre: "Producto de prueba",
    unidad_medida: "pieza",
    almacenes: ["Norte"],
    existencias: { Norte: 4 },
    activo: true
};
const movementRow = {
    id: "movement-1",
    fecha: "2026-12-03T20:00:00.000Z",
    tarima: "PAL-1",
    lote: "LOT-1",
    evento: "Ingreso",
    ubicacion: "A-1",
    escaner: "SCANNER-01"
};
function supabaseQuery(table) {
    const query = {
        select() { return query; },
        eq() { return query; },
        maybeSingle: async () => ({ data: { company_id: companyId }, error: null }),
        then(resolve, reject) {
            const data = table === "Producto" ? [productRow] : table === "Movimiento" ? [movementRow] : [];
            return Promise.resolve({ data, error: null }).then(resolve, reject);
        }
    };
    return query;
}
require.cache[supabasePath] = {
    id: supabasePath,
    filename: supabasePath,
    loaded: true,
    exports: {
        createClient: () => ({
            auth: { getUser: async () => ({ data: { user: { id: "user-test" } }, error: null }) },
            from: supabaseQuery
        })
    }
};
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_PUBLISHABLE_KEY = "test-key";
const router = require("../api-routes");
if (originalMongo) require.cache[mongoPath] = originalMongo;
else delete require.cache[mongoPath];
if (originalSupabase) require.cache[supabasePath] = originalSupabase;
else delete require.cache[supabasePath];

async function withServer(run) {
    const app = express();
    app.use(express.json());
    app.use("/api", router);
    const server = await new Promise(resolve => {
        const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
    });
    try {
        await run(`http://127.0.0.1:${server.address().port}/api`);
    } finally {
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
}

test("sincroniza stock y movimientos de la empresa autenticada a Mongo", async () => {
    stored.consulta_stock = [];
    stored.consulta_movimientos = [];
    await withServer(async api => {
        const response = await fetch(`${api}/mongo/consultas/sync`, {
            method: "POST",
            headers: { authorization: "Bearer test-token", "content-type": "application/json" },
            body: "{}"
        });
        assert.equal(response.status, 200);
        const result = await response.json();
        assert.equal(result.products, 1);
        assert.equal(result.movements, 1);
        assert.equal(Number.isNaN(Date.parse(result.syncedAt)), false);
    });
    assert.equal(stored.consulta_stock[0].company_id, companyId);
    assert.equal(stored.consulta_stock[0].total, 4);
    assert.equal(stored.consulta_movimientos[0].movimiento_id, "movement-1");
});

test("guarda búsquedas en Mongo con la empresa y usuario de la sesión", async () => {
    stored.consulta_busquedas = [];
    await withServer(async api => {
        const response = await fetch(`${api}/mongo/consultas/searches`, {
            method: "POST",
            headers: { authorization: "Bearer test-token", "content-type": "application/json" },
            body: JSON.stringify({ type: "lote", term: "LOT-1", resultCount: 1 })
        });
        assert.equal(response.status, 201);
        assert.deepEqual(await response.json(), { saved: true });
    });
    assert.equal(stored.consulta_busquedas.length, 1);
    assert.equal(stored.consulta_busquedas[0].company_id, companyId);
    assert.equal(stored.consulta_busquedas[0].user_id, "user-test");
    assert.equal(stored.consulta_busquedas[0].termino, "LOT-1");
});
