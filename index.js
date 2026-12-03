const express = require("express");
const path = require("path");
const { MongoClient } = require("mongodb");
const apiRoutes = require("./api-routes");
const app = express();
const PORT = process.env.PORT || 3001;
const frontendPath = path.join(__dirname, "frontend", "dist", "frontend", "browser");
app.use(express.json({ limit: "1mb" }));
let mongoClient;
let mongoConnection;

async function checkMongoConnection() {
    if (!mongoClient) {
        mongoClient = new MongoClient(process.env.MONGODB_URI, {
            serverSelectionTimeoutMS: 5000
        });
    }

    if (!mongoConnection) {
        mongoConnection = mongoClient.connect().catch(error => {
            mongoConnection = null;
            throw error;
        });
    }

    await mongoConnection;
    const databaseName = process.env.MONGODB_DB?.trim();
    const database = databaseName ? mongoClient.db(databaseName) : mongoClient.db();
    await database.command({ ping: 1 });
}

app.get("/api/config", (_req, res) => {
    const url = process.env.SUPABASE_URL;
    const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

    if (!url || !publishableKey) {
        return res.status(503).json({ message: "Falta configurar Supabase en el servidor." });
    }

    res.json({ url, publishableKey, productTable: "Producto" });
});

app.get("/api/mongo/status", async (_req, res) => {
    if (!process.env.MONGODB_URI?.trim()) {
        return res.status(503).json({
            connected: false,
            message: "MongoDB no está configurado. Agrega MONGODB_URI al archivo .env del servidor."
        });
    }

    try {
        await checkMongoConnection();
        return res.json({ connected: true, message: "Conexión con MongoDB correcta." });
    } catch (error) {
        console.error("MongoDB connection check failed:", error instanceof Error ? error.message : String(error));
        return res.status(503).json({
            connected: false,
            message: "No se pudo conectar con MongoDB. Revisa la URI, las credenciales, la lista de IP permitidas en Atlas y la conexión de red."
        });
    }
});

app.use("/api", apiRoutes);

app.use("/api", (_req, res) => {
    res.status(404).json({ message: "Ruta de API no encontrada." });
});

// Interfaz Angular Material
app.use(express.static(frontendPath));

// Interfaz anterior disponible mientras se completa la migración
app.use("/legacy", express.static(path.join(__dirname, "public")));

app.get(/.*/, (_req, res) => {
    res.sendFile(path.join(frontendPath, "index.html"));
});

app.listen(PORT, () => {
    console.log(`PalletTrack funcionando en el puerto ${PORT}`);
});
