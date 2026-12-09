
"use strict";

const express = require("express");
const backend = require("./backend/server");

const app = express();

app.disable("x-powered-by");

app.use(async (req, res, next) => {
    try {
        await backend.ready;
        next();
    } catch {
        res.status(503).json({
            success: false,
            message: "Service temporarily unavailable"
        });
    }
});

app.use(backend.app);

module.exports = app;
