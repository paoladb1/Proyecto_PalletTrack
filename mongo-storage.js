const { MongoClient } = require("mongodb");

let mongoClient;
let mongoConnection;

async function getMongoDatabase() {
    const uri = process.env.MONGODB_URI?.trim();
    if (!uri) {
        throw Object.assign(new Error("MongoDB no está configurado. Agrega MONGODB_URI al archivo .env del servidor."), { status: 503 });
    }

    if (!mongoClient) {
        mongoClient = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    }
    if (!mongoConnection) {
        mongoConnection = mongoClient.connect().catch(error => {
            mongoConnection = null;
            throw Object.assign(new Error("No se pudo conectar con MongoDB. Revisa la URI, las credenciales, la IP permitida y la red."), {
                status: 503,
                cause: error
            });
        });
    }

    await mongoConnection;
    const databaseName = process.env.MONGODB_DB?.trim();
    return databaseName ? mongoClient.db(databaseName) : mongoClient.db();
}

async function checkMongoConnection() {
    const database = await getMongoDatabase();
    await database.command({ ping: 1 });
}

module.exports = { getMongoDatabase, checkMongoConnection };
