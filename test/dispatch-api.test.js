const assert = require("node:assert/strict");
const { test } = require("node:test");
const express = require("express");

const companyId = "company-test";
let dispatchState = "Despachada";
let updateCalls = 0;
let deleteCalls = 0;

function query(table) {
    const q = {
        select() { return q; },
        eq() { return q; },
        maybeSingle: async () => ({ data: table === "profiles" ? { company_id: companyId } : { codigo: "PAL-1", orden: "ORD-1", lote: "LOT-1", sku: null, almacen: null, producto: "Producto", ubicacion: "A-1", estado: dispatchState }, error: null }),
        update() { updateCalls++; return q; },
        delete() { deleteCalls++; return q; }
    };
    return q;
}

const supabasePath = require.resolve("@supabase/supabase-js");
const originalSupabase = require.cache[supabasePath];
require.cache[supabasePath] = {
    id: supabasePath, filename: supabasePath, loaded: true,
    exports: { createClient: () => ({
        auth: { getUser: async () => ({ data: { user: { id: "user-test" } }, error: null }) },
        from: query
    }) }
};
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_PUBLISHABLE_KEY = "test-key";
const router = require("../api-routes");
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
        const address = server.address();
        await run(`http://127.0.0.1:${address.port}/api/dispatches/PAL-1`);
    } finally {
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
}

test("no permite editar ni borrar despachos confirmados", async () => {
    dispatchState = "Despachada";
    updateCalls = 0;
    deleteCalls = 0;
    await withServer(async url => {
        const headers = { authorization: "Bearer test-token", "content-type": "application/json" };
        const patch = await fetch(url, { method: "PATCH", headers, body: JSON.stringify({ orden: "ORD-2" }) });
        assert.equal(patch.status, 409);
        const deletion = await fetch(url, { method: "DELETE", headers });
        assert.equal(deletion.status, 409);
    });
    assert.equal(updateCalls, 0);
    assert.equal(deleteCalls, 0);
});

test("permite eliminar despachos pendientes", async () => {
    dispatchState = "Pendiente";
    deleteCalls = 0;
    await withServer(async url => {
        const response = await fetch(url, { method: "DELETE", headers: { authorization: "Bearer test-token" } });
        assert.equal(response.status, 204);
    });
    assert.equal(deleteCalls, 1);
});
