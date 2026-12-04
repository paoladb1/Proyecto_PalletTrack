const express = require("express");
const { createClient } = require("@supabase/supabase-js");
const { randomUUID } = require("node:crypto");
const { getMongoDatabase } = require("./mongo-storage");

const router = express.Router();

const resources = {
    products: {
        table: "Producto",
        id: "sku",
        columns: "sku,nombre,unidad_medida,almacenes,existencias,activo",
        toRow: value => ({
            sku: value.sku,
            nombre: value.producto,
            unidad_medida: value.unidad,
            almacenes: value.almacenes,
            existencias: value.existencias,
            activo: value.activo
        }),
        fromRow: row => ({
            sku: row.sku,
            producto: row.nombre,
            unidad: row.unidad_medida,
            almacenes: row.almacenes ?? [],
            existencias: row.existencias ?? {},
            activo: row.activo
        })
    },
    warehouses: {
        table: "Almacen",
        id: "id",
        columns: "id,nombre",
        toRow: value => ({ nombre: value.nombre.trim() }),
        fromRow: row => ({ id: row.id, nombre: row.nombre })
    },
    locations: {
        table: "Ubicacion",
        id: "codigo_posicion",
        columns: "codigo_posicion,almacen_id,rack,nivel,estado",
        toRow: value => ({ codigo_posicion: value.codigo, almacen_id: value.almacenId, rack: value.rack, nivel: value.nivel, estado: value.estado }),
        fromRow: row => ({ codigo: row.codigo_posicion, almacenId: row.almacen_id ?? null, rack: row.rack, nivel: row.nivel, estado: row.estado })
    },
    dispatches: {
        table: "Despacho",
        id: "codigo",
        columns: "codigo,orden,lote,sku,almacen,producto,ubicacion,estado",
        toRow: value => ({ codigo: value.codigo, orden: value.orden, lote: value.lote, sku: value.sku ?? null, almacen: value.almacen ?? null, producto: value.producto, ubicacion: value.ubicacion, estado: value.estado }),
        fromRow: row => ({ codigo: row.codigo, orden: row.orden, lote: row.lote, sku: row.sku ?? undefined, almacen: row.almacen ?? undefined, producto: row.producto, ubicacion: row.ubicacion, estado: row.estado })
    },
    movements: {
        table: "Movimiento",
        id: "id",
        columns: "id,fecha,tarima,lote,evento,ubicacion,escaner",
        toRow: value => ({ fecha: value.fecha, tarima: value.tarima, lote: value.lote, evento: value.evento, ubicacion: value.ubicacion, escaner: value.escaner }),
        fromRow: row => ({ id: row.id, fecha: row.fecha, tarima: row.tarima, lote: row.lote, evento: row.evento, ubicacion: row.ubicacion, escaner: row.escaner })
    },
    telemetry: {
        table: "Telemetria",
        id: "id",
        columns: "id,escaner,tarima,bateria,evento,descripcion,fecha",
        toRow: value => ({ escaner: value.escaner, tarima: value.tarima, bateria: value.bateria, evento: value.evento, descripcion: value.descripcion, fecha: value.fecha }),
        fromRow: row => ({ id: row.id, escaner: row.escaner, tarima: row.tarima, bateria: row.bateria, evento: row.evento, descripcion: row.descripcion, fecha: row.fecha })
    }
};

function createUserClient(token) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw Object.assign(new Error("Supabase no está configurado en el servidor."), { status: 503 });
    return createClient(url, key, {
        auth: { autoRefreshToken: false, persistSession: false },
        global: { headers: { Authorization: `Bearer ${token}` } }
    });
}

async function authenticate(req, res, next) {
    const token = req.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return res.status(401).json({ message: "Inicia sesión para usar la API." });
    try {
        const client = createUserClient(token);
        const { data, error } = await client.auth.getUser(token);
        if (error || !data.user) return res.status(401).json({ message: "La sesión no es válida o expiró." });
        const { data: profile, error: profileError } = await client.from("profiles").select("company_id").eq("user_id", data.user.id).maybeSingle();
        if (profileError) throw profileError;
        if (!profile?.company_id) return res.status(403).json({ message: "La cuenta no tiene una empresa asignada." });
        req.db = client;
        req.user = data.user;
        req.companyId = profile.company_id;
        next();
    } catch (error) {
        next(error);
    }
}

function sendError(res, error) {
    const message = error?.message || "Error al procesar la solicitud.";
    const badRequestCodes = new Set(["22P02", "23502", "23514", "22001"]);
    const status = error?.status || (["23505", "P0001"].includes(error?.code) ? 409 : error?.code === "42501" ? 403 : badRequestCodes.has(error?.code) ? 400 : 500);
    res.status(status).json({ message });
}

function validateResource(name, value) {
    const text = (...keys) => keys.every(key => typeof value[key] === "string" && value[key].trim().length > 0);
    const optionalText = (...keys) => keys.every(key => value[key] === undefined || value[key] === null || typeof value[key] === "string");
    if (!value || typeof value !== "object" || Array.isArray(value)) return "El cuerpo debe ser un objeto JSON.";
    if (name === "products") {
        if (!text("sku", "producto", "unidad")) return "SKU, producto y unidad son obligatorios.";
        if (!Array.isArray(value.almacenes) || value.almacenes.some(warehouse => typeof warehouse !== "string" || !warehouse.trim() || warehouse.length > 80)) return "Agrega nombres de almacén válidos (hasta 80 caracteres).";
        if (new Set(value.almacenes.map(warehouse => warehouse.trim().toLocaleLowerCase("es-MX"))).size !== value.almacenes.length) return "No repitas almacenes.";
        if (!value.existencias || typeof value.existencias !== "object" || Array.isArray(value.existencias)) return "Las existencias por almacén no son válidas.";
        if (Object.keys(value.existencias).some(key => !value.almacenes.includes(key) || !Number.isInteger(value.existencias[key]) || value.existencias[key] < 0)) return "Cada almacén debe tener existencias enteras iguales o mayores a cero.";
        if (value.almacenes.some(warehouse => !Object.hasOwn(value.existencias, warehouse))) return "Faltan existencias para uno o más almacenes.";
        if (typeof value.activo !== "boolean") return "El estado activo debe ser verdadero o falso.";
    } else if (name === "warehouses") {
        if (!text("nombre") || value.nombre.trim().length > 100) return "El nombre del almacén es obligatorio y no puede superar 100 caracteres.";
    } else if (name === "locations") {
        if (!text("codigo", "rack", "nivel", "almacenId")) return "Código, almacén, rack y nivel son obligatorios.";
        if (!["Disponible", "Ocupado"].includes(value.estado)) return "El estado debe ser Disponible u Ocupado.";
    } else if (name === "dispatches") {
        if (!text("codigo", "orden", "lote", "producto", "ubicacion")) return "Código, orden, lote, producto y ubicación son obligatorios.";
        if (!optionalText("sku")) return "El SKU debe ser texto.";
        if (value.almacen !== undefined && value.almacen !== null && (typeof value.almacen !== "string" || !value.almacen.trim() || value.almacen.length > 80)) return "El almacén no es válido.";
    } else if (name === "movements") {
        if (!text("fecha", "tarima", "lote", "evento", "ubicacion", "escaner")) return "Completa los campos del movimiento.";
        if (Number.isNaN(Date.parse(value.fecha))) return "La fecha del movimiento no es válida.";
    } else if (name === "telemetry") {
        if (!text("escaner", "tarima", "evento", "descripcion", "fecha")) return "Completa los campos de telemetría.";
        if (!Number.isInteger(value.bateria) || value.bateria < 0 || value.bateria > 100) return "La batería debe ser un entero entre 0 y 100.";
        if (Number.isNaN(Date.parse(value.fecha))) return "La fecha de telemetría no es válida.";
    }
    return null;
}

function mapResource(resource, row) {
    return resource.fromRow(row);
}

router.use(authenticate);

router.post("/products/:sku/transfer", async (req, res, next) => {
    try {
        const { transferId, almacenOrigen, almacenDestino, cantidad } = req.body ?? {};
        if (typeof transferId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(transferId)
            || typeof almacenOrigen !== "string" || !almacenOrigen.trim()
            || typeof almacenDestino !== "string" || !almacenDestino.trim()
            || !Number.isInteger(cantidad) || cantidad <= 0) {
            return res.status(400).json({ message: "Selecciona almacenes válidos y una cantidad entera mayor a cero." });
        }

        const { data, error } = await req.db.rpc("transfer_product_between_warehouses", {
            p_transfer_id: transferId,
            p_sku: req.params.sku,
            p_almacen_origen: almacenOrigen.trim(),
            p_almacen_destino: almacenDestino.trim(),
            p_cantidad: cantidad
        });
        if (error) throw error;
        if (!data?.product || !data?.transfer) throw new Error("Supabase no devolvió el resultado del traspaso.");

        const transfer = data.transfer;
        const mongoDocument = {
            movimiento_id: transfer.id,
            company_id: req.companyId,
            user_id: transfer.user_id,
            tipo: "traspaso_producto",
            evento: "Traspaso de producto",
            sku: transfer.sku,
            producto: transfer.producto,
            unidad: transfer.unidad,
            almacen_origen: transfer.almacen_origen,
            almacen_destino: transfer.almacen_destino,
            cantidad: transfer.cantidad,
            existencias_origen: transfer.existencias_origen,
            existencias_destino: transfer.existencias_destino,
            fecha: transfer.created_at,
            created_at: new Date(transfer.created_at)
        };

        try {
            const database = await getMongoDatabase();
            const collection = database.collection("consulta_movimientos");
            await collection.createIndex({ company_id: 1, movimiento_id: 1 }, { unique: true });
            await collection.updateOne(
                { company_id: req.companyId, movimiento_id: transfer.id },
                { $set: mongoDocument },
                { upsert: true }
            );
            return res.json({ product: data.product, mongoSynced: true, transferId: transfer.id });
        } catch (mongoError) {
            console.error("Product transfer MongoDB logging failed:", mongoError instanceof Error ? mongoError.message : String(mongoError));
            return res.json({
                product: data.product,
                mongoSynced: false,
                transferId: transfer.id,
                message: "Las existencias y el traspaso quedaron guardados en Supabase, pero MongoDB no está disponible. Reintenta el registro cuando se restablezca; el mismo traspaso no volverá a descontarse."
            });
        }
    } catch (error) {
        next(error);
    }
});

router.post("/mongo/consultas/sync", async (req, res, next) => {
    try {
        const [productsResult, movementsResult, transfersResult] = await Promise.all([
            req.db.from("Producto").select(resources.products.columns).eq("company_id", req.companyId),
            req.db.from("Movimiento").select(resources.movements.columns).eq("company_id", req.companyId),
            req.db.from("product_transfers").select("id,user_id,sku,producto,unidad,almacen_origen,almacen_destino,cantidad,existencias_origen,existencias_destino,created_at").eq("company_id", req.companyId)
        ]);
        if (productsResult.error) throw productsResult.error;
        if (movementsResult.error) throw movementsResult.error;
        if (transfersResult.error) throw transfersResult.error;

        const database = await getMongoDatabase();
        const products = database.collection("consulta_stock");
        const movements = database.collection("consulta_movimientos");
        await Promise.all([
            products.createIndex({ company_id: 1, sku: 1 }, { unique: true }),
            movements.createIndex({ company_id: 1, movimiento_id: 1 }, { unique: true })
        ]);

        const syncId = randomUUID();
        const syncedAt = new Date();
        const productDocuments = productsResult.data.map(row => {
            const product = resources.products.fromRow(row);
            const total = product.almacenes.reduce((sum, warehouse) => sum + (product.existencias[warehouse] ?? 0), 0);
            return { ...product, total, company_id: req.companyId, sync_id: syncId, synced_at: syncedAt };
        });
        const movementDocuments = movementsResult.data.map(row => ({
            ...resources.movements.fromRow(row),
            movimiento_id: row.id,
            company_id: req.companyId,
            sync_id: syncId,
            synced_at: syncedAt
        })).concat(transfersResult.data.map(transfer => ({
            movimiento_id: transfer.id,
            company_id: req.companyId,
            user_id: transfer.user_id,
            tipo: "traspaso_producto",
            evento: "Traspaso de producto",
            sku: transfer.sku,
            producto: transfer.producto,
            unidad: transfer.unidad,
            almacen_origen: transfer.almacen_origen,
            almacen_destino: transfer.almacen_destino,
            cantidad: transfer.cantidad,
            existencias_origen: transfer.existencias_origen,
            existencias_destino: transfer.existencias_destino,
            fecha: transfer.created_at,
            created_at: new Date(transfer.created_at),
            sync_id: syncId,
            synced_at: syncedAt
        })));

        if (productDocuments.length) {
            await products.bulkWrite(productDocuments.map(document => ({
                updateOne: {
                    filter: { company_id: req.companyId, sku: document.sku },
                    update: { $set: document },
                    upsert: true
                }
            })));
        }
        await products.deleteMany({ company_id: req.companyId, sync_id: { $ne: syncId } });

        if (movementDocuments.length) {
            await movements.bulkWrite(movementDocuments.map(document => ({
                updateOne: {
                    filter: { company_id: req.companyId, movimiento_id: document.movimiento_id },
                    update: { $set: document },
                    upsert: true
                }
            })));
        }
        await movements.deleteMany({ company_id: req.companyId, sync_id: { $ne: syncId } });

        res.json({ products: productDocuments.length, movements: movementDocuments.length, syncedAt: syncedAt.toISOString() });
    } catch (error) {
        next(error);
    }
});

router.post("/mongo/consultas/searches", async (req, res, next) => {
    try {
        const { type, term, resultCount } = req.body ?? {};
        if (!["tarima", "lote", "stock"].includes(type)
            || typeof term !== "string"
            || term.length > 120
            || !Number.isInteger(resultCount)
            || resultCount < 0) {
            return res.status(400).json({ message: "Los datos de la consulta no son válidos." });
        }

        const database = await getMongoDatabase();
        const collection = database.collection("consulta_busquedas");
        await collection.createIndex({ company_id: 1, created_at: -1 });
        await collection.insertOne({
            company_id: req.companyId,
            user_id: req.user.id,
            tipo: type,
            termino: term.trim(),
            resultados: resultCount,
            created_at: new Date()
        });
        res.status(201).json({ saved: true });
    } catch (error) {
        next(error);
    }
});

router.get("/inventory", async (req, res, next) => {
    try {
        const requests = Object.entries(resources).map(async ([name, resource]) => {
            const { data, error } = await req.db.from(resource.table).select(resource.columns).eq("company_id", req.companyId);
            if (error) throw error;
            return [name, data.map(row => mapResource(resource, row))];
        });
        const [entries, companyResult] = await Promise.all([
            Promise.all(requests),
            req.db.from("companies").select("name,rfc,correo,telefono,direccion").eq("id", req.companyId).single()
        ]);
        if (companyResult.error) throw companyResult.error;
        res.json({ ...Object.fromEntries(entries), company: { nombre: companyResult.data.name, rfc: companyResult.data.rfc ?? "", correo: companyResult.data.correo ?? "", telefono: companyResult.data.telefono ?? "", direccion: companyResult.data.direccion ?? "" } });
    } catch (error) { next(error); }
});

router.post("/dispatches/:code/confirm", async (req, res, next) => {
    try {
        const { error } = await req.db.rpc("confirm_dispatch", { p_codigo: req.params.code, p_fecha: new Date().toISOString() });
        if (error) throw error;
        res.status(204).end();
    } catch (error) { next(error); }
});

router.get("/company", async (req, res, next) => {
    try {
        const { data, error } = await req.db.from("companies").select("name,rfc,correo,telefono,direccion").eq("id", req.companyId).single();
        if (error) throw error;
        res.json({ nombre: data.name, rfc: data.rfc ?? "", correo: data.correo ?? "", telefono: data.telefono ?? "", direccion: data.direccion ?? "" });
    } catch (error) { next(error); }
});

router.put("/company", async (req, res, next) => {
    try {
        const value = req.body ?? {};
        if (typeof value.nombre !== "string" || !value.nombre.trim()) return res.status(400).json({ message: "El nombre de la empresa es obligatorio." });
        if (["rfc", "correo", "telefono", "direccion"].some(key => value[key] !== undefined && typeof value[key] !== "string")) {
            return res.status(400).json({ message: "RFC, correo, teléfono y dirección deben ser texto." });
        }
        const { data, error } = await req.db.from("companies").update({ name: value.nombre.trim(), rfc: value.rfc ?? "", correo: value.correo ?? "", telefono: value.telefono ?? "", direccion: value.direccion ?? "" }).eq("id", req.companyId).select("name,rfc,correo,telefono,direccion").single();
        if (error) throw error;
        res.json({ nombre: data.name, rfc: data.rfc ?? "", correo: data.correo ?? "", telefono: data.telefono ?? "", direccion: data.direccion ?? "" });
    } catch (error) { next(error); }
});

router.get("/:resource", async (req, res, next) => {
    try {
        const resource = resources[req.params.resource];
        if (!resource) return res.status(404).json({ message: "Recurso no encontrado." });
        const { data, error } = await req.db.from(resource.table).select(resource.columns).eq("company_id", req.companyId);
        if (error) throw error;
        res.json(data.map(row => mapResource(resource, row)));
    } catch (error) { next(error); }
});

router.get("/:resource/:id", async (req, res, next) => {
    try {
        const resource = resources[req.params.resource];
        if (!resource) return res.status(404).json({ message: "Recurso no encontrado." });
        const { data, error } = await req.db.from(resource.table).select(resource.columns).eq("company_id", req.companyId).eq(resource.id, req.params.id).maybeSingle();
        if (error) throw error;
        if (!data) return res.status(404).json({ message: "No se encontró el registro." });
        res.json(mapResource(resource, data));
    } catch (error) { next(error); }
});

router.post("/:resource", async (req, res, next) => {
    try {
        const resource = resources[req.params.resource];
        if (!resource) return res.status(404).json({ message: "Recurso no encontrado." });
        const value = req.body ?? {};
        const validationError = validateResource(req.params.resource, value);
        if (validationError) return res.status(400).json({ message: validationError });
        const row = { ...resource.toRow(value), company_id: req.companyId };
        if (req.params.resource === "dispatches") row.estado = "Pendiente";
        const { data, error } = await req.db.from(resource.table).insert(row).select(resource.columns).single();
        if (error) throw error;
        res.status(201).json(mapResource(resource, data));
    } catch (error) { next(error); }
});

for (const method of ["put", "patch"]) {
    router[method]("/:resource/:id", async (req, res, next) => {
        try {
            const resource = resources[req.params.resource];
            if (!resource) return res.status(404).json({ message: "Recurso no encontrado." });
            const value = req.body ?? {};
            let current;
            if (req.params.resource === "dispatches" || method === "patch") {
                const result = await req.db.from(resource.table).select(resource.columns).eq("company_id", req.companyId).eq(resource.id, req.params.id).maybeSingle();
                current = result.data;
                if (result.error) throw result.error;
                if (!current) return res.status(404).json({ message: "No se encontró el registro." });
                if (req.params.resource === "dispatches" && current.estado !== "Pendiente") {
                    return res.status(409).json({ message: "No se puede modificar un despacho confirmado." });
                }
                if (req.params.resource === "dispatches" && Object.hasOwn(value, "estado")) {
                    return res.status(409).json({ message: "Confirma el despacho con POST /api/dispatches/:codigo/confirm para ajustar inventario y registrar su historial." });
                }
                if (method === "patch") {
                    const merged = resource.fromRow(current);
                    Object.assign(merged, value);
                    Object.assign(value, merged);
                } else if (req.params.resource === "dispatches") {
                    value.estado = current.estado;
                }
            }
            const validationError = validateResource(req.params.resource, value);
            if (validationError) return res.status(400).json({ message: validationError });
            const row = resource.toRow(value);
            const { data, error } = await req.db.from(resource.table).update(row).eq("company_id", req.companyId).eq(resource.id, req.params.id).select(resource.columns).maybeSingle();
            if (error) throw error;
            if (!data) return res.status(404).json({ message: "No se encontró el registro." });
            res.json(mapResource(resource, data));
        } catch (error) { next(error); }
    });
}

router.delete("/:resource/:id", async (req, res, next) => {
    try {
        const resource = resources[req.params.resource];
        if (!resource) return res.status(404).json({ message: "Recurso no encontrado." });
        if (req.params.resource === "dispatches") {
            const { data: current, error: readError } = await req.db.from(resource.table).select(resource.columns).eq("company_id", req.companyId).eq(resource.id, req.params.id).maybeSingle();
            if (readError) throw readError;
            if (!current) return res.status(404).json({ message: "No se encontró el registro." });
            if (current.estado !== "Pendiente") return res.status(409).json({ message: "No se puede eliminar un despacho confirmado." });
        }
        if (req.params.resource === "warehouses") {
            const { data: warehouse, error: readError } = await req.db.from(resource.table).select(resource.columns).eq("company_id", req.companyId).eq(resource.id, req.params.id).maybeSingle();
            if (readError) throw readError;
            if (!warehouse) return res.status(404).json({ message: "No se encontró el almacén." });
            const { data: products, error: productsError } = await req.db.from("Producto").select("sku,almacenes").eq("company_id", req.companyId);
            if (productsError) throw productsError;
            const isInUse = products.some(product => (product.almacenes ?? []).some(name => name.toLocaleLowerCase("es-MX") === warehouse.nombre.toLocaleLowerCase("es-MX")));
            if (isInUse) return res.status(409).json({ message: "No se puede eliminar un almacén que tiene productos asociados." });
        }
        const { data, error } = await req.db.from(resource.table).delete().eq("company_id", req.companyId).eq(resource.id, req.params.id).select(resource.id).maybeSingle();
        if (error) throw error;
        if (!data) return res.status(404).json({ message: "No se encontró el registro." });
        res.status(204).end();
    } catch (error) { next(error); }
});

router.use((error, _req, res, _next) => sendError(res, error));

module.exports = router;
