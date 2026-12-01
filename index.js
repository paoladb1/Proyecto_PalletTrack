const express = require("express");
const path = require("path");
const app = express();
const PORT = process.env.PORT || 3000;
const frontendPath = path.join(__dirname, "frontend", "dist", "frontend", "browser");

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
